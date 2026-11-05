import { beforeEach, describe, expect, it } from "vitest";
import { publishStaging } from "../src/operations.ts";
import { serveSite } from "../src/site-handler.ts";
import { ReleaseStore } from "../src/store.ts";
import { serveTool } from "../src/tools-handler.ts";
import { COMMIT_A, CONFIGS, files, idOf, toolEntry } from "./helpers.ts";
import { MemoryBucket } from "./memory-bucket.ts";

let store: ReleaseStore;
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
	store = new ReleaseStore(new MemoryBucket());
	build = await idOf(files("v1"));
	await store.putBuild("demo", build, files("v1"), { created_at: "", files: [] });
	await publishStaging(
		store,
		COMMIT_A,
		[toolEntry("demo", build)],
		new Date("2026-11-05T08:00:00Z"),
	);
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
		await store.setDisabledTools(["demo"]);
		expect((await tool(`${staging}/${build}/`)).status).toBe(404);
	});

	it("sends the bare tool origin to the tool's page in the shell", async () => {
		const response = await tool(`${staging}/`);
		expect(response.status).toBe(302);
		expect(response.headers.get("Location")).toBe("http://staging.app.localhost:4173/t/demo");
		expect((await tool("http://other.staging-tools.localhost:4174/")).status).toBe(404);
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
		await store.setDisabledTools(["demo"]);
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
