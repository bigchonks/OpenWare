import { beforeEach, describe, expect, it } from "vitest";
import { serveSite } from "../src/site-handler.ts";
import { ReleaseReader } from "../src/store.ts";
import { files, idOf, MemoryBucket, toolEntry } from "../src/testing.ts";
import { serveTool } from "../src/tools-handler.ts";
import { CONFIGS, seedRelease, setDisabled } from "./helpers.ts";

let bucket: MemoryBucket;
let store: ReleaseReader;
let build: string;

const tool = (url: string) => serveTool(new Request(url), store, CONFIGS);
const site = (url: string) =>
	serveSite(new Request(url), {
		source: store,
		configs: CONFIGS,
		assets: async () =>
			new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }),
	});

beforeEach(async () => {
	bucket = new MemoryBucket();
	store = new ReleaseReader(bucket);
	build = await idOf(files("v1"));
	await seedRelease(bucket, "staging", toolEntry("demo", build), "v1");
});

describe("tool origins", () => {
	const staging = "http://demo.staging-tools.localhost:4174";

	it("serves a build's files with the tool headers", async () => {
		const response = await tool(`${staging}/${build}/`);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-ancestors http://staging.app.localhost:4173",
		);
		expect(response.headers.get("Cache-Control")).toContain("immutable");
		expect(await (await tool(`${staging}/${build}/assets/app.js`)).text()).toBe(
			'console.log("v1")',
		);
	});

	it("serves only tools in the environment's current release", async () => {
		expect((await tool(`http://demo.tools.localhost:4174/${build}/`)).status).toBe(404);
		expect((await tool(`http://other.staging-tools.localhost:4174/${build}/`)).status).toBe(404);
		await setDisabled(bucket, ["demo"]);
		expect((await tool(`${staging}/${build}/`)).status).toBe(404);
	});

	it("sends the bare tool origin to the tool's page in the shell", async () => {
		const response = await tool(`${staging}/`);
		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe("http://staging.app.localhost:4173/t/demo");
		expect((await tool("http://other.staging-tools.localhost:4174/")).status).toBe(404);
	});

	it("sends a tool page opened in a tab to the shell, and serves it to the shell's frame", async () => {
		const opened = (dest: string) =>
			serveTool(
				new Request(`${staging}/${build}/`, { headers: { "Sec-Fetch-Dest": dest } }),
				store,
				CONFIGS,
			);
		const tab = await opened("document");
		expect(tab.status).toBe(302);
		expect(tab.headers.get("Location")).toBe("http://staging.app.localhost:4173/t/demo");
		const framed = await opened("iframe");
		expect(framed.status).toBe(200);
		expect(framed.headers.get("Vary")).toBe("Sec-Fetch-Dest");
	});

	it("refuses unknown builds, unsafe paths and unknown hosts", async () => {
		expect((await tool(`${staging}/${"0".repeat(32)}/`)).status).toBe(404);
		expect((await tool(`${staging}/${build}/%2e%2e/%2e%2e/build.json`)).status).toBe(404);
		expect((await tool(`http://demo.example.com/${build}/`)).status).toBe(404);
	});
});

describe("shell site", () => {
	it("answers the environment's release, without turned-off tools", async () => {
		const manifest = await (
			await site("http://staging.app.localhost:4173/releases/current.json")
		).json();
		expect(manifest).toMatchObject({
			environment: "staging",
			tools_origin: "http://{tool}.staging-tools.localhost:4174",
		});
		expect(manifest.release.tools.map((entry: { id: string }) => entry.id)).toEqual(["demo"]);
		await setDisabled(bucket, ["demo"]);
		const after = await (
			await site("http://staging.app.localhost:4173/releases/current.json")
		).json();
		expect(after.release.tools).toEqual([]);
		const production = await (await site("http://app.localhost:4173/releases/current.json")).json();
		expect(production.release).toBeNull();
	});

	it("serves the shell with a CSP that frames only its own environment's tools", async () => {
		const response = await site("http://app.localhost:4173/tools/demo");
		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-src http://*.tools.localhost:4174",
		);
		expect((await site("http://unknown.localhost:4173/")).status).toBe(404);
	});

	it("lets browsers keep hashed build files, but not the page or a missing file", async () => {
		const assets = async (request: Request) =>
			request.url.endsWith(".js")
				? new Response("", { headers: { "Content-Type": "text/javascript" } })
				: new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } });
		const get = (url: string) =>
			serveSite(new Request(url), { source: store, configs: CONFIGS, assets });
		const script = await get("http://app.localhost:4173/assets/index-abc123.js");
		expect(script.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
		expect(script.headers.get("Content-Security-Policy")).toContain("script-src 'self'");
		const missing = await get("http://app.localhost:4173/assets/index-gone.css");
		expect(missing.headers.get("Cache-Control")).toBeNull();
		expect((await get("http://app.localhost:4173/")).headers.get("Cache-Control")).toBeNull();
	});

	it("keeps crawlers off every environment except production", async () => {
		const staging = await site("http://staging.app.localhost:4173/robots.txt");
		expect(await staging.text()).toBe("User-agent: *\nDisallow: /\n");
		expect(await (await site("http://app.localhost:4173/robots.txt")).text()).toBe(
			"<!doctype html>",
		);
	});

	it("forwards /api to the accounts service, and says so when there is none", async () => {
		const forwarded: string[] = [];
		const response = await serveSite(new Request("http://app.localhost:4173/api/me"), {
			source: store,
			configs: CONFIGS,
			assets: async () => new Response("shell"),
			api: async (request) => {
				forwarded.push(request.url);
				return new Response('{"user":null}');
			},
		});
		expect(await response.text()).toBe('{"user":null}');
		expect(forwarded).toEqual(["http://app.localhost:4173/api/me"]);
		const missing = await site("http://app.localhost:4173/api/me");
		expect(missing.status).toBe(404);
		expect((await missing.json()).error.code).toBe("UNAVAILABLE");
	});
});

describe("behind a tunnel that ends TLS", () => {
	const configs = [
		{
			name: "staging" as const,
			shell_origin: "https://suite-staging.example.com",
			tools_origin: "https://suite-staging-tool-{tool}.example.com",
		},
	];

	it("matches plain-http requests on host and answers with the configured https origins", async () => {
		const response = await serveTool(
			new Request(`http://suite-staging-tool-demo.example.com/${build}/`),
			store,
			configs,
		);
		expect(response.status).toBe(200);
		const csp = response.headers.get("Content-Security-Policy") ?? "";
		expect(csp).toContain("script-src 'self' https://suite-staging-tool-demo.example.com");
		expect(csp).toContain("frame-ancestors https://suite-staging.example.com");
	});

	it("lists each released tool in frame-src when the pattern has no CSP wildcard", async () => {
		const response = await serveSite(new Request("http://suite-staging.example.com/"), {
			source: store,
			configs,
			assets: async () => new Response("<!doctype html>"),
		});
		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-src https://suite-staging-tool-demo.example.com;",
		);
	});
});
