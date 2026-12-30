import { beforeAll, describe, expect, it } from "vitest";
import { STORAGE_LIMIT, WORK_SESSION_LIMIT } from "../src/store.ts";
import { Browser, type TestApi, testApi } from "./api.ts";

let api: TestApi;

beforeAll(async () => {
	api = await testApi();
});

/** The bytes a state takes in storage: its JSON text in UTF-8. */
const size = (state: unknown) => new TextEncoder().encode(JSON.stringify(state)).byteLength;

const key = (userId: string, id: string) => `users/${userId}/work-sessions/${id}`;

async function signedUp(name: string) {
	const browser = new Browser(api);
	const { user } = await (await browser.signUp(name)).json();
	return { browser, userId: String(user.id) };
}

const save = (browser: Browser, id: string, body: unknown) =>
	browser.request("PUT", `/api/work-sessions/${id}`, body);

const entry = (title: string, state: unknown, tool = "notes") => ({ tool, title, state });

const used = async (browser: Browser) =>
	(await (await browser.request("GET", "/api/me")).json()).storage.used;

const opened = async (browser: Browser, id: string) =>
	(await browser.request("GET", `/api/work-sessions/${id}`)).json();

describe("work sessions", () => {
	it("creates, reads, replaces and deletes a session, tracking storage", async () => {
		const { browser, userId } = await signedUp("Ada");
		const id = crypto.randomUUID();
		const state = { layers: [{ name: 'Café \u0000"x"', opacity: 0.5 }], zoom: 2 };
		const created = await save(browser, id, entry("  Poster  ", state, "image-editor"));
		expect(created.status).toBe(201);
		const session = await created.json();
		expect(session).toEqual({
			id,
			tool: "image-editor",
			shared: false,
			title: "Poster",
			size: size(state),
			createdAt: expect.any(Number),
			modifiedAt: expect.any(Number),
			missing: [],
		});
		expect(await used(browser)).toBe(size(state));
		expect(api.files.objects.has(key(userId, id))).toBe(true);
		const { missing: _, ...listed } = session;
		expect(await opened(browser, id)).toEqual({ ...listed, role: "edit", files: [], state });

		const smaller = { zoom: 1 };
		const replaced = await save(browser, id, entry("Poster v2", smaller, "image-editor"));
		expect(replaced.status).toBe(200);
		const after = await replaced.json();
		expect(after).toMatchObject({ id, title: "Poster v2", size: size(smaller) });
		expect(after.createdAt).toBe(session.createdAt);
		expect(after.modifiedAt).toBeGreaterThanOrEqual(session.modifiedAt);
		expect(await used(browser)).toBe(size(smaller));
		expect((await opened(browser, id)).state).toEqual(smaller);

		expect((await save(browser, crypto.randomUUID(), entry("Empty", null))).status).toBe(201);
		expect(await used(browser)).toBe(size(smaller) + size(null));

		expect((await browser.request("DELETE", `/api/work-sessions/${id}`)).status).toBe(204);
		expect(await used(browser)).toBe(size(null));
		expect(api.files.objects.has(key(userId, id))).toBe(false);
		expect((await browser.request("GET", `/api/work-sessions/${id}`)).status).toBe(404);
		expect((await browser.request("DELETE", `/api/work-sessions/${id}`)).status).toBe(404);
	});

	it("lists sessions newest modified first, without their state", async () => {
		const { browser } = await signedUp("Lin");
		const [a, b, c] = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
		await save(browser, a, entry("A", 1));
		await save(browser, b, entry("B", 2));
		await save(browser, c, entry("C", 3));
		await save(browser, a, entry("A again", 4));
		const listed = await (await browser.request("GET", "/api/work-sessions")).json();
		expect(listed.map((session: { title: string }) => session.title)).toEqual([
			"A again",
			"C",
			"B",
		]);
		expect(Object.keys(listed[0]).sort()).toEqual(
			["createdAt", "id", "modifiedAt", "shared", "size", "title", "tool"].sort(),
		);
		expect((await new Browser(api).request("GET", "/api/work-sessions")).status).toBe(401);
	});

	it("keeps each user's sessions private", async () => {
		const { browser: ada } = await signedUp("Ada");
		const id = crypto.randomUUID();
		await save(ada, id, entry("Mine", { secret: 1 }));
		const { browser: eve } = await signedUp("Eve");
		expect(await (await eve.request("GET", "/api/work-sessions")).json()).toEqual([]);
		expect((await eve.request("GET", `/api/work-sessions/${id}`)).status).toBe(404);
		expect((await save(eve, id, entry("Taken", 1))).status).toBe(404);
		expect((await eve.request("DELETE", `/api/work-sessions/${id}`)).status).toBe(404);
		expect(await opened(ada, id)).toMatchObject({ title: "Mine", state: { secret: 1 } });
		expect(await used(eve)).toBe(0);
	});

	it("answers 404 for an id no session can have", async () => {
		const { browser } = await signedUp("Hedy");
		const ids = ["abc", "-".repeat(36), "%00", "%E0%A4%A", crypto.randomUUID().toUpperCase()];
		for (const id of ids) {
			expect((await save(browser, id, entry("x", 1))).status).toBe(404);
			expect((await browser.request("GET", `/api/work-sessions/${id}`)).status).toBe(404);
			expect((await browser.request("DELETE", `/api/work-sessions/${id}`)).status).toBe(404);
		}
	});

	it("refuses a bad tool or title, a missing state and a change of tool", async () => {
		const { browser } = await signedUp("Grace");
		const id = crypto.randomUUID();
		const status = async (body: unknown, to = id) => (await save(browser, to, body)).status;
		for (const tool of ["", "Notes", "1notes", "notes_app", "a".repeat(65), 7])
			expect(await status({ tool, title: "x", state: 1 })).toBe(400);
		for (const title of ["", "   ", "a".repeat(121), "😀".repeat(121), "a\u0000b", 7])
			expect(await status({ tool: "notes", title, state: 1 })).toBe(400);
		expect(await status({ tool: "notes", title: "x" })).toBe(400);
		expect(await status([1])).toBe(400);
		const unsent = await browser.request("PUT", `/api/work-sessions/${id}`, new Uint8Array(1));
		expect(unsent.status).toBe(415);
		expect(await used(browser)).toBe(0);

		expect(await status(entry("a".repeat(120), 1, "a".repeat(64)))).toBe(201);
		expect(await status(entry("😀".repeat(120), 1), crypto.randomUUID())).toBe(201);
		const moved = await save(browser, id, entry("x", 1, "other-app"));
		expect(moved.status).toBe(400);
		expect((await moved.json()).error.code).toBe("INVALID_REQUEST");
		expect((await opened(browser, id)).tool).toBe("a".repeat(64));
	});

	it("refuses a save a full account cannot hold and stores nothing", async () => {
		const { browser, userId } = await signedUp("Full");
		const id = crypto.randomUUID();
		await save(browser, id, entry("Kept", "abcdef"));
		await api.sql`UPDATE users SET storage_used = ${STORAGE_LIMIT} WHERE id = ${userId}`;
		const objects = api.files.objects.size;
		const refused = await save(browser, crypto.randomUUID(), entry("New", 1));
		expect(refused.status).toBe(413);
		expect(await refused.json()).toEqual({
			error: { code: "QUOTA_EXCEEDED", message: "Your 1 GB of cloud storage is full" },
		});
		expect((await save(browser, id, entry("Kept", "abcdefgh"))).status).toBe(413);
		expect((await opened(browser, id)).state).toBe("abcdef");

		expect((await save(browser, id, entry("Kept", "abc"))).status).toBe(200);
		expect(await used(browser)).toBe(STORAGE_LIMIT - 3);
		expect(api.files.objects.size).toBe(objects);
	});

	it("refuses a new session past the session limit, but still replaces one", async () => {
		const { browser, userId } = await signedUp("Many");
		await api.sql`
			INSERT INTO work_sessions (id, user_id, tool, title, size)
			SELECT gen_random_uuid(), ${userId}, 'notes', 'empty', 0
			FROM generate_series(1, ${WORK_SESSION_LIMIT})`;
		const objects = api.files.objects.size;
		const refused = await save(browser, crypto.randomUUID(), entry("More", null));
		expect(refused.status).toBe(413);
		expect(await refused.json()).toEqual({
			error: { code: "QUOTA_EXCEEDED", message: "An account can keep 1,000 sessions" },
		});
		expect(api.files.objects.size).toBe(objects);
		const [held] = await (await browser.request("GET", "/api/work-sessions")).json();
		expect((await save(browser, held.id, entry("Kept", null))).status).toBe(200);
	});

	it("counts saves for each account under a key of their own, from the shell only", async () => {
		const { browser, userId } = await signedUp("Rate");
		api.limits.refused.add(`work-sessions:${userId}`);
		const refused = await save(browser, crypto.randomUUID(), entry("x", 1));
		api.limits.refused.delete(`work-sessions:${userId}`);
		expect(refused.status).toBe(429);
		expect((await save(browser, crypto.randomUUID(), entry("x", 1))).status).toBe(201);

		const tool = new Browser(api, "http://notes.tools.localhost:4174");
		tool.cookie = browser.cookie;
		expect((await save(tool, crypto.randomUUID(), entry("x", 1))).status).toBe(403);
	});
});
