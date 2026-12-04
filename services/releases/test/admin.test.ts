import {
	COMMIT_A,
	COMMIT_B,
	desktopEntry,
	desktopFiles,
	digestFiles,
	files,
	idOf,
	MemoryBucket,
	toolEntry,
} from "@openware/platform/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { handleAdmin } from "../src/admin.ts";
import { ReleaseStore } from "../src/store.ts";
import { TOKEN, uploadForm } from "./helpers.ts";

let bucket: MemoryBucket;
let store: ReleaseStore;
let clock: Date;

function call(method: string, path: string, body?: unknown, token = TOKEN) {
	const init: RequestInit = { method, headers: { Authorization: `Bearer ${token}` } };
	if (body instanceof FormData) init.body = body;
	else if (body !== undefined) init.body = JSON.stringify(body);
	return handleAdmin(
		{ store, token: TOKEN, now: () => clock },
		new Request(`http://x${path}`, init),
	);
}

async function upload(tool: string, version: string): Promise<string> {
	const build = await idOf(files(version));
	expect((await call("PUT", `/admin/builds/${tool}/${build}`, uploadForm(files(version)))).ok).toBe(
		true,
	);
	return build;
}

beforeEach(() => {
	bucket = new MemoryBucket();
	store = new ReleaseStore(bucket);
	clock = new Date("2026-11-05T08:00:00Z");
});

describe("admin API", () => {
	it("refuses requests without the token", async () => {
		expect((await call("GET", "/admin/state", undefined, "wrong")).status).toBe(401);
		const unconfigured = await handleAdmin(
			{ store, token: undefined, now: () => clock },
			new Request("http://x/admin/state"),
		);
		expect(unconfigured.status).toBe(404);
	});

	it("stores a build only when its files hash to its name, and never overwrites it", async () => {
		const build = await idOf(files("v1"));
		const wrong = await call("PUT", `/admin/builds/demo/${build}`, uploadForm(files("v2")));
		expect(wrong.status).toBe(400);
		expect((await call("PUT", `/admin/builds/demo/${build}`, uploadForm(files("v1")))).status).toBe(
			201,
		);
		const again = await call("PUT", `/admin/builds/demo/${build}`, uploadForm(files("v2")));
		expect(again.status).toBe(200);
		expect(await (await store.buildFile("demo", build, "assets/app.js"))?.size).toBe(
			files("v1")[1]?.data.length,
		);
		expect((await call("GET", `/admin/builds/demo/${build}`)).status).toBe(200);
	});

	it("refuses a build over the size limit by the bytes it sends, whatever its headers say", async () => {
		const build = await idOf(files("v1"));
		const sent = (limit: number, headers: Record<string, string> = {}) =>
			handleAdmin(
				{ store, token: TOKEN, now: () => clock, maxBuildBytes: limit },
				new Request(`http://x/admin/builds/demo/${build}`, {
					method: "PUT",
					headers: { Authorization: `Bearer ${TOKEN}`, ...headers },
					body: uploadForm(files("v1")),
				}),
			);
		const unannounced = await sent(100);
		expect(unannounced.status).toBe(413);
		expect(await unannounced.json()).toEqual({ error: "The build is too large" });
		expect((await sent(100, { "Content-Length": "50" })).status).toBe(413);
		expect((await sent(100_000, { "Content-Length": "100001" })).status).toBe(413);
		expect(await store.hasBuild("demo", build)).toBe(false);
		expect((await sent(100_000)).status).toBe(201);
	});

	it("answers a body that is not a form, or has none, with 400", async () => {
		const build = await idOf(files("v1"));
		for (const body of ["not a form", undefined]) {
			const response = await call("PUT", `/admin/builds/demo/${build}`, body);
			expect(response.status).toBe(400);
			expect(await response.json()).toEqual({ error: "The body must be multipart/form-data" });
		}
	});

	it("stores a build's files as they were sent, with their hashes listed by path", async () => {
		const build = await upload("demo", "v1");
		const record = await (await call("GET", `/admin/builds/demo/${build}`)).json();
		expect(record.files).toEqual(await digestFiles(files("v1")));
		expect(record.files.map((file: { path: string }) => file.path)).toEqual([
			"assets/app.js",
			"index.html",
		]);
		const stored = await bucket.get(`builds/demo/${build}/files/assets/app.js`);
		expect(await stored?.text()).toBe('console.log("v1")');
	});

	it("refuses unsafe build paths", async () => {
		const unsafe = [{ path: "../escape.js", data: new TextEncoder().encode("x") }];
		const build = await idOf(unsafe);
		expect((await call("PUT", `/admin/builds/demo/${build}`, uploadForm(unsafe))).status).toBe(400);
	});

	it("publishes staging only from uploaded builds, and skips an unchanged tool list", async () => {
		const missing = await call("POST", "/admin/releases", {
			commit: COMMIT_A,
			tools: [toolEntry("demo", "0".repeat(32))],
		});
		expect(missing.status).toBe(409);
		const build = await upload("demo", "v1");
		const first = await call("POST", "/admin/releases", {
			commit: COMMIT_A,
			tools: [toolEntry("demo", build)],
		});
		expect(first.status).toBe(201);
		const same = await call("POST", "/admin/releases", {
			commit: COMMIT_B,
			tools: [toolEntry("demo", build)],
		});
		expect(same.status).toBe(200);
		expect(await store.history("staging")).toHaveLength(1);
	});

	it("publishes a desktop tool's downloads only when they are files of its build", async () => {
		const desktop = await desktopEntry("demo", desktopFiles("v1"));
		const form = uploadForm(desktopFiles("v1"));
		expect((await call("PUT", `/admin/builds/demo/${desktop.build}`, form)).status).toBe(201);
		const [first, ...rest] = desktop.downloads ?? [];
		const publish = (downloads: unknown) =>
			call("POST", "/admin/releases", { commit: COMMIT_A, tools: [{ ...desktop, downloads }] });
		const other = await publish([{ ...first, sha256: "0".repeat(64) }, ...rest]);
		expect(other.status).toBe(409);
		expect(await other.json()).toEqual({
			error: `${first?.file} is not a file of build ${desktop.build}`,
		});
		for (const invalid of [
			[],
			[first, first],
			[{ ...first, os: "plan9" }],
			[{ ...first, size: 0 }],
		])
			expect(await (await publish(invalid)).json()).toEqual({
				error: "demo: downloads are invalid",
			});
		const published = await publish(desktop.downloads);
		expect(published.status).toBe(201);
		expect((await store.current("staging"))?.tools[0]?.downloads).toEqual(desktop.downloads);
		await call("POST", "/admin/promote");
		expect((await store.current("production"))?.tools[0]?.downloads).toEqual(desktop.downloads);
	});

	it("carries a version, its changes and signatures through publishing, promotion and rollback", async () => {
		const versioned = async (label: string, version: string) => {
			const desktop = await desktopEntry("demo", desktopFiles(label));
			await call("PUT", `/admin/builds/demo/${desktop.build}`, uploadForm(desktopFiles(label)));
			return {
				...desktop,
				version,
				changes: [
					{ version, date: "2026-11-05T08:00:00.000Z", added: [`Feature of ${label}`], fixed: [] },
				],
				downloads: (desktop.downloads ?? []).map((download) => ({
					...download,
					signature: "c".repeat(128),
				})),
			};
		};
		const first = await versioned("v1", "0.1.1");
		const published = await call("POST", "/admin/releases", { commit: COMMIT_A, tools: [first] });
		expect(published.status).toBe(201);
		expect((await published.json()).release.tools).toEqual([first]);
		await call("POST", "/admin/promote");
		expect((await store.current("production"))?.tools).toEqual([first]);

		clock = new Date("2026-11-05T09:00:00Z");
		const second = await versioned("v2", "0.1.2");
		second.changes.push(...first.changes);
		await call("POST", "/admin/releases", { commit: COMMIT_B, tools: [second] });
		await call("POST", "/admin/promote");
		expect((await store.current("production"))?.tools).toEqual([second]);
		await call("POST", "/admin/environments/production/rollback", {});
		expect((await store.current("production"))?.tools).toEqual([first]);
		expect((await store.current("staging"))?.tools).toEqual([second]);

		const sameBuild = await call("POST", "/admin/releases", {
			commit: COMMIT_B,
			tools: [{ ...second, changes: [] }],
		});
		expect(sameBuild.status).toBe(201);
		const state = await (await call("GET", "/admin/state")).json();
		expect(state.environments.staging.current.tools[0].changes).toEqual([]);
		expect(state.environments.production.current.tools[0].version).toBe("0.1.1");
	});

	it("refuses a version, changes or a signature that is malformed", async () => {
		const desktop = await desktopEntry("demo", desktopFiles("v1"));
		await call("PUT", `/admin/builds/demo/${desktop.build}`, uploadForm(desktopFiles("v1")));
		const publish = async (extra: Record<string, unknown>) => {
			const response = await call("POST", "/admin/releases", {
				commit: COMMIT_A,
				tools: [{ ...desktop, ...extra }],
			});
			return [response.status, (await response.json()).error];
		};
		expect(await publish({ version: "0.1" })).toEqual([400, "demo: version is invalid"]);
		expect(await publish({ changes: [{ version: "0.1.1" }] })).toEqual([
			400,
			"demo: changes are invalid",
		]);
		const signed = desktop.downloads?.map((download) => ({ ...download, signature: "zz" }));
		expect(await publish({ version: "0.1.1", downloads: signed })).toEqual([
			400,
			"demo: downloads are invalid",
		]);
		expect(await publish({ notes: [] })).toEqual([400, "demo: unexpected or missing fields"]);
		expect(await store.current("staging")).toBeNull();
	});

	it("rejects malformed releases", async () => {
		const bad = await call("POST", "/admin/releases", {
			commit: COMMIT_A,
			tools: [{ ...toolEntry("demo", "0".repeat(32)), capabilities: ["shell.root"] }],
		});
		expect(bad.status).toBe(400);
		expect(await bad.json()).toEqual({ error: "demo: capabilities are invalid" });
	});

	it("promotes staging and rolls production back in one step", async () => {
		const v1 = await upload("demo", "v1");
		await call("POST", "/admin/releases", { commit: COMMIT_A, tools: [toolEntry("demo", v1)] });
		await call("POST", "/admin/promote");
		clock = new Date("2026-11-05T09:00:00Z");
		const v2 = await upload("demo", "v2");
		await call("POST", "/admin/releases", {
			commit: COMMIT_B,
			tools: [toolEntry("demo", v2, COMMIT_B)],
		});
		await call("POST", "/admin/promote");
		expect((await store.current("production"))?.tools[0]?.build).toBe(v2);

		const rolledBack = await call("POST", "/admin/environments/production/rollback", {});
		expect(rolledBack.status).toBe(200);
		expect((await store.current("production"))?.tools[0]?.build).toBe(v1);
		const none = await call("POST", "/admin/environments/production/rollback", {});
		expect(none.status).toBe(409);
	});

	it("rolls back to a named release", async () => {
		const v1 = await upload("demo", "v1");
		await call("POST", "/admin/releases", { commit: COMMIT_A, tools: [toolEntry("demo", v1)] });
		const [first] = await store.history("staging");
		clock = new Date("2026-11-05T09:00:00Z");
		const v2 = await upload("demo", "v2");
		await call("POST", "/admin/releases", { commit: COMMIT_B, tools: [toolEntry("demo", v2)] });
		const response = await call("POST", "/admin/environments/staging/rollback", { release: first });
		expect(response.status).toBe(200);
		expect(await store.currentId("staging")).toBe(first);
	});

	it("sets the schedule and the turned-off tools, and reports state", async () => {
		expect((await call("PUT", "/admin/schedule", { enabled: true, hours_utc: [25] })).status).toBe(
			400,
		);
		expect(
			(await call("PUT", "/admin/schedule", { enabled: true, hours_utc: [3, 15] })).status,
		).toBe(200);
		expect((await call("PUT", "/admin/disabled", { tools: ["demo"] })).status).toBe(200);
		const state = await (await call("GET", "/admin/state")).json();
		expect(state).toMatchObject({
			schedule: { enabled: true, hours_utc: [3, 15] },
			disabled_tools: ["demo"],
			environments: { staging: { current: null, history: [] } },
		});
	});
});
