import { beforeEach, describe, expect, it } from "vitest";
import { serveSite } from "../src/site-handler.ts";
import { ReleaseReader } from "../src/store.ts";
import {
	desktopEntry,
	desktopFiles,
	files,
	idOf,
	MemoryBucket,
	toolEntry,
} from "../src/testing.ts";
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

	it("answers a desktop tool's download with the file to save, also in a tab", async () => {
		const desktop = await desktopEntry("demo", desktopFiles("v1"));
		await seedRelease(bucket, "staging", desktop, "v1");
		const url = `${staging}/${desktop.build}/demo-windows-x86_64.exe`;
		const response = await serveTool(
			new Request(url, { headers: { "Sec-Fetch-Dest": "document" } }),
			store,
			CONFIGS,
		);
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Disposition")).toBe(
			'attachment; filename="demo-windows-x86_64.exe"',
		);
		expect(response.headers.get("Content-Type")).toBe(
			"application/vnd.microsoft.portable-executable",
		);
		expect(await response.text()).toBe("windows app v1");
		const archive = await tool(`${staging}/${desktop.build}/demo-linux-x86_64.tar.gz`);
		expect(archive.headers.get("Content-Type")).toBe("application/gzip");
		expect(archive.headers.get("Content-Disposition")).toContain("demo-linux-x86_64.tar.gz");
		expect((await tool(`${staging}/${desktop.build}/assets/app.js`)).status).toBe(404);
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

	describe("update feed", () => {
		const changes = [
			{ version: "0.1.47", date: "2026-11-14T18:35:20+00:00", added: ["Zoom"], fixed: [] },
		];
		const feedOf = async (url: string) => {
			const response = await site(url);
			return { response, body: await response.json() };
		};

		it("gives a desktop app's version, changes and downloads at absolute addresses", async () => {
			const desktop = await desktopEntry("demo", desktopFiles("v1"));
			const [windows, linux] = desktop.downloads ?? [];
			if (windows === undefined || linux === undefined) throw new Error("no downloads");
			const signed = { ...windows, signature: "c".repeat(128) };
			const entry = { ...desktop, version: "0.1.47", changes, downloads: [signed, linux] };
			await seedRelease(bucket, "staging", entry, "v1");
			const { response, body } = await feedOf(
				"http://staging.app.localhost:4173/releases/apps/demo.json",
			);
			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe("application/json");
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			const base = `http://demo.staging-tools.localhost:4174/${desktop.build}`;
			expect(body).toEqual({
				id: "demo",
				name: "Tool demo",
				version: "0.1.47",
				page: "http://staging.app.localhost:4173/apps/demo",
				changes,
				downloads: [
					{
						os: "windows",
						arch: "x86_64",
						url: `${base}/demo-windows-x86_64.exe`,
						size: windows.size,
						sha256: windows.sha256,
						signature: "c".repeat(128),
					},
					{
						os: "linux",
						arch: "x86_64",
						url: `${base}/demo-linux-x86_64.tar.gz`,
						size: linux.size,
						sha256: linux.sha256,
					},
				],
			});
			expect(body.downloads[1]).not.toHaveProperty("signature");
			expect((await tool(body.downloads[0].url)).status).toBe(200);
		});

		it("answers an app without a version or downloads with null and empty lists", async () => {
			const { body } = await feedOf("http://staging.app.localhost:4173/releases/apps/demo.json");
			expect(body).toEqual({
				id: "demo",
				name: "Tool demo",
				version: null,
				page: "http://staging.app.localhost:4173/apps/demo",
				changes: [],
				downloads: [],
			});
		});

		it("answers each environment from its own release and origins", async () => {
			const staging = "http://staging.app.localhost:4173/releases/apps/demo.json";
			const production = "http://app.localhost:4173/releases/apps/demo.json";
			expect((await feedOf(production)).response.status).toBe(404);
			const desktop = { ...(await desktopEntry("demo", desktopFiles("v2"))), version: "0.1.48" };
			await seedRelease(bucket, "production", desktop, "v2");
			const { body } = await feedOf(production);
			expect(body.version).toBe("0.1.48");
			expect(body.page).toBe("http://app.localhost:4173/apps/demo");
			expect(body.downloads[0].url).toBe(
				`http://demo.tools.localhost:4174/${desktop.build}/demo-windows-x86_64.exe`,
			);
			expect((await feedOf(staging)).body.version).toBeNull();
		});

		it("needs no browser headers and ignores the query", async () => {
			const response = await serveSite(
				new Request("http://staging.app.localhost:4173/releases/apps/demo.json?v=1", {
					headers: { "User-Agent": "suite-native/0.1.47" },
				}),
				{ source: store, configs: CONFIGS, assets: async () => new Response("shell") },
			);
			expect((await response.json()).id).toBe("demo");
		});

		it("answers 404 for an unknown or turned-off app and for any other address", async () => {
			const at = (path: string) =>
				feedOf(`http://staging.app.localhost:4173/releases/apps/${path}`);
			for (const path of ["other.json", "demo", "demo.txt", "", ".json", "demo/x.json", "A.json"]) {
				const { response, body } = await at(path);
				expect(response.status, path).toBe(404);
				expect(body, path).toEqual({ error: "Unknown app" });
			}
			await setDisabled(bucket, ["demo"]);
			expect((await at("demo.json")).response.status).toBe(404);
		});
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

	it("gives the update feed the configured https origins", async () => {
		const response = await serveSite(
			new Request("http://suite-staging.example.com/releases/apps/demo.json"),
			{ source: store, configs, assets: async () => new Response("shell") },
		);
		const feed = await response.json();
		expect(feed.page).toBe("https://suite-staging.example.com/apps/demo");
		const desktop = await desktopEntry("demo", desktopFiles("v1"));
		await seedRelease(bucket, "staging", desktop, "v1");
		const again = await serveSite(
			new Request("http://suite-staging.example.com/releases/apps/demo.json"),
			{ source: store, configs, assets: async () => new Response("shell") },
		);
		expect((await again.json()).downloads[0].url).toBe(
			`https://suite-staging-tool-demo.example.com/${desktop.build}/demo-windows-x86_64.exe`,
		);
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
