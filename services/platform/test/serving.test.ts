import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, releasesReadOnce } from "../src/cached-source.ts";
import { OPENWARE_APP_ID, type Release, type ToolRelease } from "../src/release.ts";
import { serveSite } from "../src/site-handler.ts";
import { ReleaseReader, type ReleaseSource, releaseKeys } from "../src/store.ts";
import {
	COMMIT_A,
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

	it("serves a file whose extension names an object property as plain bytes", async () => {
		for (const name of ["a.constructor", "a.__proto__"]) {
			await bucket.put(releaseKeys.buildFile("demo", build, `assets/${name}`), "data");
			const response = await tool(`${staging}/${build}/assets/${name}`);
			expect(response.status).toBe(200);
			expect(response.headers.get("Content-Type")).toBe("application/octet-stream");
		}
	});

	it("keeps an SVG the frame loaded from answering a later visit in a tab", async () => {
		await bucket.put(releaseKeys.buildFile("demo", build, "assets/icon.svg"), "<svg/>");
		const image = await tool(`${staging}/${build}/assets/icon.svg`);
		expect(image.headers.get("Content-Type")).toBe("image/svg+xml");
		expect(image.headers.get("Vary")).toBe("Sec-Fetch-Dest");
		expect((await tool(`${staging}/${build}/assets/app.js`)).headers.get("Vary")).toBeNull();
	});

	describe("a part of a file", () => {
		const url = () => `${staging}/${build}/assets/app.js`;
		const whole = 'console.log("v1")';
		const ranged = (range: string, extra: Record<string, string> = {}) =>
			serveTool(new Request(url(), { headers: { Range: range, ...extra } }), store, CONFIGS);

		it("is offered on every file, which names its version", async () => {
			const response = await tool(url());
			expect(response.headers.get("Accept-Ranges")).toBe("bytes");
			expect(response.headers.get("ETag")).toBe(`"${build}"`);
		});

		it.each([
			["bytes=0-6", "console", "bytes 0-6/17"],
			["bytes=8-", 'log("v1")', "bytes 8-16/17"],
			["bytes=-4", 'v1")', "bytes 13-16/17"],
			["bytes=12-999", '"v1")', "bytes 12-16/17"],
			["bytes=-999", whole, "bytes 0-16/17"],
		])("answers %s with those bytes", async (range, text, contentRange) => {
			const response = await ranged(range);
			expect(response.status).toBe(206);
			expect(response.headers.get("Content-Range")).toBe(contentRange);
			expect(response.headers.get("Content-Length")).toBe(String(text.length));
			expect(response.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
			expect(response.headers.get("Content-Security-Policy")).toContain("frame-ancestors");
			expect(await response.text()).toBe(text);
		});

		it.each(["bytes=17-", "bytes=99-100", "bytes=-0"])(
			"refuses %s, which is past the end",
			async (range) => {
				const response = await ranged(range);
				expect(response.status).toBe(416);
				expect(response.headers.get("Content-Range")).toBe("bytes */17");
				expect(await response.text()).toBe("");
			},
		);

		it.each(["bytes=0-1,4-5", "bytes=5-2", "bytes=-", "items=0-1", "bytes=a-b"])(
			"answers %s with the whole file",
			async (range) => {
				const response = await ranged(range);
				expect(response.status).toBe(200);
				expect(response.headers.get("Content-Range")).toBeNull();
				expect(await response.text()).toBe(whole);
			},
		);

		it("resumes only the version the browser already has a part of", async () => {
			const same = await ranged("bytes=8-", { "If-Range": `"${build}"` });
			expect(same.status).toBe(206);
			for (const other of [`"${"0".repeat(32)}"`, "Thu, 05 Nov 2026 08:00:00 GMT"]) {
				const response = await ranged("bytes=8-", { "If-Range": other });
				expect(response.status).toBe(200);
				expect(await response.text()).toBe(whole);
			}
		});

		it.each([
			() => `"${build}"`,
			() => `W/"${build}"`,
			() => `"${"0".repeat(32)}", "${build}"`,
			() => "*",
		])("tells a browser whose copy is current so, without the file", async (validator) => {
			for (const method of ["GET", "HEAD"]) {
				const response = await serveTool(
					new Request(url(), {
						method,
						headers: { "If-None-Match": validator(), Range: "bytes=0-6" },
					}),
					store,
					CONFIGS,
				);
				expect(response.status).toBe(304);
				expect(response.headers.get("ETag")).toBe(`"${build}"`);
				expect(response.headers.get("Cache-Control")).toContain("immutable");
				expect(response.headers.get("Content-Length")).toBeNull();
				expect(response.headers.get("Content-Range")).toBeNull();
				expect(await response.text()).toBe("");
			}
		});

		it("sends the file to a browser whose copy is of another version, or of a file that is gone", async () => {
			const asking = (path: string, validator: string) =>
				serveTool(
					new Request(`${staging}/${build}/${path}`, { headers: { "If-None-Match": validator } }),
					store,
					CONFIGS,
				);
			const other = await asking("assets/app.js", `"${"0".repeat(32)}"`);
			expect(other.status).toBe(200);
			expect(await other.text()).toBe(whole);
			expect((await asking("assets/gone.js", `"${build}"`)).status).toBe(404);
			expect((await asking("assets/gone.js", "*")).status).toBe(404);
		});

		it("resumes a desktop download", async () => {
			const desktop = await desktopEntry("demo", desktopFiles("v1"));
			await seedRelease(bucket, "staging", desktop, "v1");
			const response = await serveTool(
				new Request(`${staging}/${desktop.build}/demo-windows-x86_64.exe`, {
					headers: { Range: "bytes=8-", "If-Range": `"${desktop.build}"` },
				}),
				store,
				CONFIGS,
			);
			expect(response.status).toBe(206);
			expect(response.headers.get("Content-Disposition")).toContain("demo-windows-x86_64.exe");
			expect(await response.text()).toBe("app v1");
		});

		it("is not found for a file the build does not have", async () => {
			const response = await serveTool(
				new Request(`${staging}/${build}/assets/gone.js`, { headers: { Range: "bytes=0-1" } }),
				store,
				CONFIGS,
			);
			expect(response.status).toBe(404);
		});
	});

	it("answers HEAD with the file's headers, without opening the file", async () => {
		const opened = vi.spyOn(bucket, "get");
		const head = (path: string) =>
			serveTool(new Request(`${staging}/${build}/${path}`, { method: "HEAD" }), store, CONFIGS);
		const response = await head("assets/app.js");
		expect(response.status).toBe(200);
		expect(response.headers.get("Content-Length")).toBe("17");
		expect(response.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
		expect(response.body).toBeNull();
		expect((await head("assets/gone.js")).status).toBe(404);
		const files = opened.mock.calls.filter(([key]) => key.startsWith("builds/"));
		expect(files).toEqual([]);
	});

	it("refuses unknown builds, unsafe paths and unknown hosts", async () => {
		expect((await tool(`${staging}/${"0".repeat(32)}/`)).status).toBe(404);
		expect((await tool(`${staging}/${build}/%2e%2e/%2e%2e/build.json`)).status).toBe(404);
		expect((await tool(`http://demo.example.com/${build}/`)).status).toBe(404);
	});

	it("hands a host that is no tool origin to the given answer, and keeps tool origins", async () => {
		const origin = vi.fn(async (request: Request) => new Response(`origin ${request.url}`));
		const routed = (url: string) => serveTool(new Request(url), store, CONFIGS, origin);
		const other = await routed("http://sim.example.com/health");
		expect(await other.text()).toBe("origin http://sim.example.com/health");
		expect((await routed(`${staging}/${build}/`)).status).toBe(200);
		expect((await routed(`${staging}/${"0".repeat(32)}/`)).status).toBe(404);
		expect(origin).toHaveBeenCalledTimes(1);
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
					headers: { "User-Agent": "openware-native/0.1.47" },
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

	describe("app catalog", () => {
		const at = "http://staging.app.localhost:4173/releases/apps.json";
		const changes = [
			{ version: "0.2.1", date: "2026-11-14T18:35:20+00:00", added: ["Fades"], fixed: [] },
		];

		/** Makes a staging release of these tools current, each with its build's files stored. */
		async function release(tools: ToolRelease[]): Promise<void> {
			const stored: Release = {
				id: "20261106T080000Z-00000000",
				environment: "staging",
				created_at: "2026-11-06T08:00:00.000Z",
				commit: COMMIT_A,
				origin: "build",
				from: null,
				tools,
			};
			await bucket.put(releaseKeys.release("staging", stored.id), JSON.stringify(stored));
			await bucket.put(releaseKeys.current("staging"), stored.id);
		}

		it("lists every app with its feed, a browser app with where it opens", async () => {
			const desktop = await desktopEntry("wave", desktopFiles("v1"));
			await release([{ ...desktop, version: "0.2.1", changes }, toolEntry("demo", build)]);
			const response = await site(at);
			expect(response.status).toBe(200);
			expect(response.headers.get("Cache-Control")).toBe("no-store");
			const body = await response.json();
			expect(body.environment).toBe("staging");
			expect(body.apps.map((app: { id: string }) => app.id)).toEqual(["wave", "demo"]);
			const [wave, demo] = body.apps;
			expect(wave).toMatchObject({
				id: "wave",
				name: "Tool wave",
				description: "A test tool",
				project: "wave",
				version: "0.2.1",
				page: "http://staging.app.localhost:4173/apps/wave",
				changes,
			});
			expect(wave).not.toHaveProperty("open");
			expect(wave.downloads[0].url).toBe(
				`http://wave.staging-tools.localhost:4174/${desktop.build}/demo-windows-x86_64.exe`,
			);
			expect(demo).toEqual({
				id: "demo",
				name: "Tool demo",
				description: "A test tool",
				project: "demo",
				version: null,
				page: "http://staging.app.localhost:4173/apps/demo",
				open: "http://staging.app.localhost:4173/t/demo",
				opens: [],
				changes: [],
				downloads: [],
			});
		});

		it("says which files each app opens, and leaves that out of an app's update feed", async () => {
			await release([
				{ ...toolEntry("demo", build), opens: [".wav", ".mp3"] },
				toolEntry("plain", build),
			]);
			const { apps } = await (await site(at)).json();
			expect(apps.map((app: { id: string; opens: string[] }) => [app.id, app.opens])).toEqual([
				["demo", [".wav", ".mp3"]],
				["plain", []],
			]);
			const feed = await site("http://staging.app.localhost:4173/releases/apps/demo.json");
			expect(await feed.json()).not.toHaveProperty("opens");
		});

		it("gives a browser app with a desktop version both its address and its downloads", async () => {
			const wrapped = {
				...(await desktopEntry("demo", desktopFiles("v1"))),
				browser: true as const,
			};
			await release([{ ...wrapped, version: "0.1.4" }]);
			const [demo] = (await (await site(at)).json()).apps;
			expect(demo.open).toBe("http://staging.app.localhost:4173/t/demo");
			expect(demo.downloads[0].url).toBe(
				`http://demo.staging-tools.localhost:4174/${wrapped.build}/demo-windows-x86_64.exe`,
			);
			expect(demo.version).toBe("0.1.4");
		});

		it("leaves out the Openware app, which has a feed of its own, and turned-off apps", async () => {
			const openware = await desktopEntry(OPENWARE_APP_ID, desktopFiles("v1"));
			await release([toolEntry("demo", build), { ...openware, version: "0.1.2" }]);
			const ids = async () =>
				(await (await site(at)).json()).apps.map((app: { id: string }) => app.id);
			expect(await ids()).toEqual(["demo"]);
			const own = await site("http://staging.app.localhost:4173/releases/apps/openware.json");
			expect((await own.json()).version).toBe("0.1.2");
			await setDisabled(bucket, ["demo"]);
			expect(await ids()).toEqual([]);
		});

		it("lists no apps where nothing is released", async () => {
			const body = await (await site("http://app.localhost:4173/releases/apps.json")).json();
			expect(body).toEqual({ environment: "production", apps: [] });
		});
	});

	it("serves the shell with a CSP that frames only its own environment's tools", async () => {
		const response = await site("http://app.localhost:4173/tools/demo");
		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-src http://*.tools.localhost:4174",
		);
		expect((await site("http://unknown.localhost:4173/")).status).toBe(404);
	});

	it("cuts the shell off from a window that opened it", async () => {
		const response = await site("http://app.localhost:4173/t/demo");
		expect(response.headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin");
	});

	it("does not pin http origins to https", async () => {
		const shell = await site("http://app.localhost:4173/");
		const frame = await tool(`http://demo.staging-tools.localhost:4174/${build}/`);
		expect(frame.status).toBe(200);
		expect(shell.headers.get("Strict-Transport-Security")).toBeNull();
		expect(frame.headers.get("Strict-Transport-Security")).toBeNull();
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

	it("lets browsers keep a hashed build file they asked about again, but not the page", async () => {
		const unchanged = (type: string | null) =>
			serveSite(new Request("http://app.localhost:4173/assets/index-abc123.js"), {
				source: store,
				configs: CONFIGS,
				assets: async () =>
					new Response(null, {
						status: 304,
						headers: {
							"Cache-Control": "public, max-age=0, must-revalidate",
							...(type === null ? {} : { "Content-Type": type }),
						},
					}),
			});
		const script = await unchanged("text/javascript");
		expect(script.status).toBe(304);
		expect(script.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
		for (const type of ["text/html; charset=utf-8", null])
			expect((await unchanged(type)).headers.get("Cache-Control")).toBe(
				"public, max-age=0, must-revalidate",
			);
	});

	it("reads the release for the page's frame-src only, not for its scripts", async () => {
		const tunnel = [
			{
				name: "staging" as const,
				shell_origin: "https://openware-staging.example.com",
				tools_origin: "https://openware-staging-tool-{tool}.example.com",
			},
		];
		const read = vi.spyOn(bucket, "get");
		const get = (path: string, type: string, status = 200) =>
			serveSite(new Request(`http://openware-staging.example.com${path}`), {
				source: store,
				configs: tunnel,
				assets: async () =>
					new Response(status === 304 ? null : "", { status, headers: { "Content-Type": type } }),
			});
		const script = await get("/assets/index-abc123.js", "text/javascript");
		expect(script.headers.get("Content-Security-Policy")).toContain("frame-src 'none';");
		expect(read).not.toHaveBeenCalled();
		const framed = "frame-src https://openware-staging-tool-demo.example.com blob:;";
		for (const status of [200, 304]) {
			const page = await get("/t/demo", "text/html; charset=utf-8", status);
			expect(page.headers.get("Content-Security-Policy")).toContain(framed);
		}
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
			shell_origin: "https://openware-staging.example.com",
			tools_origin: "https://openware-staging-tool-{tool}.example.com",
		},
	];

	it("matches plain-http requests on host and answers with the configured https origins", async () => {
		const response = await serveTool(
			new Request(`http://openware-staging-tool-demo.example.com/${build}/`),
			store,
			configs,
		);
		expect(response.status).toBe(200);
		const csp = response.headers.get("Content-Security-Policy") ?? "";
		expect(csp).toContain("script-src 'self' https://openware-staging-tool-demo.example.com");
		expect(csp).toContain("frame-ancestors https://openware-staging.example.com");
	});

	it("gives the update feed the configured https origins", async () => {
		const response = await serveSite(
			new Request("http://openware-staging.example.com/releases/apps/demo.json"),
			{ source: store, configs, assets: async () => new Response("shell") },
		);
		const feed = await response.json();
		expect(feed.page).toBe("https://openware-staging.example.com/apps/demo");
		const desktop = await desktopEntry("demo", desktopFiles("v1"));
		await seedRelease(bucket, "staging", desktop, "v1");
		const again = await serveSite(
			new Request("http://openware-staging.example.com/releases/apps/demo.json"),
			{ source: store, configs, assets: async () => new Response("shell") },
		);
		expect((await again.json()).downloads[0].url).toBe(
			`https://openware-staging-tool-demo.example.com/${desktop.build}/demo-windows-x86_64.exe`,
		);
	});

	it("lists each released tool in frame-src when the pattern has no CSP wildcard", async () => {
		const response = await serveSite(new Request("http://openware-staging.example.com/"), {
			source: store,
			configs,
			assets: async () =>
				new Response("<!doctype html>", { headers: { "Content-Type": "text/html" } }),
		});
		expect(response.headers.get("Content-Security-Policy")).toContain(
			"frame-src https://openware-staging-tool-demo.example.com blob:;",
		);
	});

	it("pins the configured https origins to https, though the request arrived as http", async () => {
		const shell = await serveSite(new Request("http://openware-staging.example.com/"), {
			source: store,
			configs,
			assets: async () => new Response("<!doctype html>"),
		});
		const frame = await serveTool(
			new Request(`http://openware-staging-tool-demo.example.com/${build}/`),
			store,
			configs,
		);
		expect(frame.status).toBe(200);
		expect(shell.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
		expect(frame.headers.get("Strict-Transport-Security")).toBe("max-age=31536000");
	});
});

describe("what a Worker keeps between requests", () => {
	/** The store behind a switch that makes its reads fail, counting the reads that were tried. */
	function flaky() {
		const state = { failing: false, reads: 0 };
		const read = <T>(value: () => Promise<T>): Promise<T> => {
			state.reads += 1;
			return state.failing ? Promise.reject(new Error("storage is down")) : value();
		};
		const source: ReleaseSource = {
			current: (environment) => read(() => store.current(environment)),
			disabledTools: () => read(() => store.disabledTools()),
			buildFile: (...file) => store.buildFile(...file),
			buildFileSize: (...file) => store.buildFileSize(...file),
		};
		return { state, source };
	}

	describe("on tool origins", () => {
		it("is the release and the turned-off tools, for a few seconds", async () => {
			const { state, source } = flaky();
			let time = 0;
			const kept = cached(source, 5000, () => time);
			expect((await kept.current("staging"))?.tools[0]?.id).toBe("demo");
			expect(await kept.disabledTools()).toEqual([]);
			await setDisabled(bucket, ["demo"]);
			time = 4999;
			expect(await kept.disabledTools()).toEqual([]);
			expect(await kept.current("production")).toBeNull();
			expect(state.reads).toBe(3);
			time = 5000;
			expect(await kept.disabledTools()).toEqual(["demo"]);
			expect((await kept.current("staging"))?.tools[0]?.id).toBe("demo");
			expect(state.reads).toBe(5);
		});

		it("is never a read that failed", async () => {
			const { state, source } = flaky();
			const kept = cached(source);
			state.failing = true;
			await expect(kept.current("staging")).rejects.toThrow("storage is down");
			await expect(kept.disabledTools()).rejects.toThrow("storage is down");
			state.failing = false;
			expect((await kept.current("staging"))?.tools[0]?.id).toBe("demo");
			expect(await kept.disabledTools()).toEqual([]);
			expect(state.reads).toBe(4);
		});

		it("answers while storage is down, and tries storage again for every request", async () => {
			const { state, source } = flaky();
			let time = 0;
			const kept = cached(source, 5000, () => time);
			const page = () =>
				serveTool(new Request(`http://demo.staging-tools.localhost:4174/${build}/`), kept, CONFIGS);
			expect((await page()).status).toBe(200);
			state.failing = true;
			time = 60_000;
			expect((await page()).status).toBe(200);
			expect((await page()).status).toBe(200);
			expect(state.reads).toBe(6);
			state.failing = false;
			await setDisabled(bucket, ["demo"]);
			expect((await page()).status).toBe(404);
		});

		it("is read anew by one request, while the others get what was read last", async () => {
			let time = 0;
			const waiting: ((tools: string[]) => void)[] = [];
			const slow: ReleaseSource = {
				current: (environment) => store.current(environment),
				disabledTools: () => new Promise((resolve) => waiting.push(resolve)),
				buildFile: (...file) => store.buildFile(...file),
				buildFileSize: (...file) => store.buildFileSize(...file),
			};
			const kept = cached(slow, 5000, () => time);
			const first = kept.disabledTools();
			waiting.shift()?.([]);
			expect(await first).toEqual([]);

			time = 5000;
			const reading = kept.disabledTools();
			time = 6999;
			expect(await kept.disabledTools()).toEqual([]);
			expect(waiting).toHaveLength(1);
			// A read that has not returned after 2 seconds no longer holds the others back: its request
			// may have been cancelled.
			time = 7000;
			const next = kept.disabledTools();
			expect(waiting).toHaveLength(2);
			waiting[1]?.(["demo"]);
			expect(await next).toEqual(["demo"]);
			// The earlier read returns late, with what the bucket held before.
			waiting[0]?.([]);
			expect(await reading).toEqual(["demo"]);
			expect(await kept.disabledTools()).toEqual(["demo"]);

			time = 12_000;
			const later = kept.disabledTools();
			expect(waiting).toHaveLength(3);
			waiting[2]?.([]);
			expect(await later).toEqual([]);
		});

		it("is read by every request of an isolate that has read nothing yet", async () => {
			const { state, source } = flaky();
			const kept = cached(source);
			const answers = await Promise.all([kept.disabledTools(), kept.disabledTools()]);
			expect(answers).toEqual([[], []]);
			expect(state.reads).toBe(2);
		});
	});

	describe("on shell origins", () => {
		const POINTER = releaseKeys.current("staging");
		const readsOf = (reads: { mock: { calls: [string, ...unknown[]][] } }) =>
			reads.mock.calls.map(([key]) => (key === POINTER ? "current" : "release"));

		it("is the release itself, read once, while which release is current is read every time", async () => {
			const reads = vi.spyOn(bucket, "get");
			const kept = releasesReadOnce(store);
			const first = await kept.current("staging");
			expect(first?.tools[0]?.id).toBe("demo");
			expect(await kept.current("staging")).toBe(first);
			expect(readsOf(reads)).toEqual(["current", "release", "current"]);

			const next = { ...first, id: "20261105T090000Z-11111111", tools: [] };
			await bucket.put(releaseKeys.release("staging", next.id), JSON.stringify(next));
			await bucket.put(POINTER, next.id);
			expect((await kept.current("staging"))?.id).toBe(next.id);
			expect(readsOf(reads).slice(3)).toEqual(["current", "release"]);
		});

		it("is not an environment's lack of a release, or a release that could not be read", async () => {
			const kept = releasesReadOnce(store);
			expect(await kept.current("production")).toBeNull();
			const release = await seedRelease(bucket, "production", toolEntry("demo", build), "v1");
			expect((await kept.current("production"))?.id).toBe(release.id);

			await bucket.put(POINTER, "20261105T090000Z-22222222");
			expect(await kept.current("staging")).toBeNull();
			await bucket.put(
				releaseKeys.release("staging", "20261105T090000Z-22222222"),
				JSON.stringify({ ...release, id: "20261105T090000Z-22222222", environment: "staging" }),
			);
			expect((await kept.current("staging"))?.id).toBe("20261105T090000Z-22222222");
		});
	});
});
