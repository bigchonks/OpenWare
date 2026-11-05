import { COMMIT_A, COMMIT_B, files, idOf, MemoryBucket, toolEntry } from "@suite/platform/testing";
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
