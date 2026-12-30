import { createHash } from "node:crypto";
import { editsBetween, type Json } from "@openware/platform/state-edits";
import { strFromU8, unzipSync } from "fflate";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { STORAGE_LIMIT } from "../src/store.ts";
import { Browser, PASSWORD, type TestApi, testApi } from "./api.ts";

let api: TestApi;
let ada: Browser;
let adaId: string;

beforeAll(async () => {
	api = await testApi();
});
beforeEach(async () => {
	ada = new Browser(api);
	adaId = (await (await ada.signUp("Ada")).json()).user.id;
});

const bytes = (text: string) => new TextEncoder().encode(text);
const hashOf = (text: string) => createHash("sha256").update(text).digest("hex");
const named = (path: string, text: string) => ({
	path,
	hash: hashOf(text),
	size: bytes(text).length,
});
const BEACH = named("media/beach.png", "beach picture");
const CLIP = named("media/clip.mp4", "a long video");

const save = (id: string, state: Json, files?: unknown, who = ada) =>
	who.request("PUT", `/api/work-sessions/${id}`, {
		tool: "slides",
		title: "Trip",
		state,
		...(files === undefined ? {} : { files }),
	});
const send = (
	session: string,
	text: string,
	paths: string[],
	{ who = ada, hash = hashOf(text) } = {},
) => {
	const query = new URLSearchParams([["session", session], ...paths.map((path) => ["path", path])]);
	return who.request("PUT", `/api/session-files/${hash}?${query}`, bytes(text));
};
const used = async (who = ada) => (await who.json("GET", "/api/me")).storage.used;
/** The contents the storage holds for the account's session files. */
const stored = () =>
	[...api.files.objects.keys()].filter((key) => key.startsWith(`users/${adaId}/session-files/`));

/** A session with a picture and a video, both stored. */
async function trip() {
	const id = crypto.randomUUID();
	const answer = await (await save(id, { slides: 1 }, [BEACH, CLIP])).json();
	expect(answer.missing.sort()).toEqual([BEACH.hash, CLIP.hash].sort());
	expect((await send(id, "beach picture", [BEACH.path])).status).toBe(200);
	expect((await send(id, "a long video", [CLIP.path])).status).toBe(200);
	return id;
}

describe("files inside documents", () => {
	it("are asked for once, kept beside the state and opened with it", async () => {
		const id = await trip();
		const again = await (await save(id, { slides: 2 }, [BEACH, CLIP])).json();
		expect(again.missing).toEqual([]);
		const total = BEACH.size + CLIP.size + '{"slides":2}'.length;
		expect(again.size).toBe(total);
		expect(await used()).toBe(total);

		const opened = await ada.json("GET", `/api/work-sessions/${id}`);
		expect(opened).toMatchObject({ files: [BEACH, CLIP], state: { slides: 2 } });
		const file = await ada.request("GET", `/api/session-files/${CLIP.hash}`);
		expect(await file.text()).toBe("a long video");
		expect(file.headers.get("Content-Security-Policy")).toBe("sandbox");
		expect(stored()).toHaveLength(2);
	});

	it("are stored and counted once however many documents use them", async () => {
		const first = await trip();
		const before = await used();
		const second = crypto.randomUUID();
		const copy = named("other/name.png", "beach picture");
		expect(await (await save(second, 1, [copy])).json()).toMatchObject({ missing: [] });
		expect(await used()).toBe(before + 1);

		expect((await ada.request("DELETE", `/api/work-sessions/${first}`)).status).toBe(204);
		expect(await used()).toBe(1 + BEACH.size);
		expect(stored()).toHaveLength(1);
		expect((await ada.request("GET", `/api/session-files/${CLIP.hash}`)).status).toBe(404);
		expect((await ada.request("GET", `/api/session-files/${BEACH.hash}`)).status).toBe(200);
		await ada.request("DELETE", `/api/work-sessions/${second}`);
		expect([await used(), stored().length]).toEqual([0, 0]);
	});

	it("go once the document no longer has them, and stay when a save says nothing", async () => {
		const id = await trip();
		await save(id, { slides: 3 });
		expect(stored()).toHaveLength(2);
		await save(id, { slides: 3 }, [CLIP]);
		expect(stored()).toHaveLength(1);
		expect(await used()).toBe('{"slides":3}'.length + CLIP.size);
		await save(id, { slides: 3 }, []);
		expect(stored()).toHaveLength(0);
	});

	it("that do not fit leave the document saved", async () => {
		const id = crypto.randomUUID();
		await save(id, "text", [BEACH]);
		await api.sql`UPDATE users SET storage_used = ${STORAGE_LIMIT - 5} WHERE id = ${adaId}`;
		const refused = await send(id, "beach picture", [BEACH.path]);
		expect(refused.status).toBe(413);
		expect((await refused.json()).error.message).toContain("1 GB");
		expect(stored()).toHaveLength(0);
		expect(await ada.json("GET", `/api/work-sessions/${id}`)).toMatchObject({
			files: [],
			state: "text",
		});
		const large = await ada.request(
			"PUT",
			`/api/session-files/${BEACH.hash}?session=${id}&path=x`,
			bytes("x"),
			{ "Content-Length": String(101 * 1024 * 1024) },
		);
		expect(large.status).toBe(413);
		expect((await large.json()).error.message).toContain("100 MB");
	});

	it("are one person's own", async () => {
		const id = await trip();
		const eve = new Browser(api);
		await eve.signUp("Eve");
		expect((await eve.request("GET", `/api/session-files/${BEACH.hash}`)).status).toBe(404);
		expect((await send(id, "x", ["x"], { who: eve })).status).toBe(404);
		// Another account's file of the same contents is no reason not to ask for it.
		const own = crypto.randomUUID();
		expect(await (await save(own, 1, [BEACH], eve)).json()).toMatchObject({
			missing: [BEACH.hash],
		});
		expect((await new Browser(api).request("GET", `/api/session-files/${BEACH.hash}`)).status).toBe(
			401,
		);
	});

	it("are refused when they are not named as they should be", async () => {
		const id = crypto.randomUUID();
		await save(id, 1);
		for (const files of [5, [5], [{ ...BEACH, hash: "abc" }], [{ ...BEACH, path: "" }], [{}]])
			expect((await save(id, 1, files)).status).toBe(400);
		expect((await send(id, "x", [])).status).toBe(400);
		expect((await send(id, "x", ["p"], { hash: "nonsense" })).status).toBe(400);
		expect((await send(crypto.randomUUID(), "x", ["p"])).status).toBe(404);
	});

	it("come with a download of all data and go with the account", async () => {
		await trip();
		const response = await ada.request("GET", "/api/account/data");
		const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
		const read = (name: string) => strFromU8(files[name] ?? new Uint8Array());
		expect(read("Sessions/Trip (slides) files/clip.mp4")).toBe("a long video");
		expect(read("Sessions/Trip (slides).json")).toBe('{"slides":1}');
		const gone = await ada.request("DELETE", "/api/account", { password: PASSWORD });
		expect(gone.status).toBe(204);
		expect(stored()).toHaveLength(0);
	});

	it("stay listed nowhere when the storage fails to take one", async () => {
		const id = crypto.randomUUID();
		await save(id, 1, [BEACH]);
		const logged = vi.spyOn(console, "error").mockImplementation(() => {});
		const put = api.files.put;
		api.files.put = async () => {
			throw new Error("The storage is down");
		};
		const failed = await send(id, "beach picture", [BEACH.path]);
		api.files.put = put;
		logged.mockRestore();
		expect(failed.status).toBe(500);
		expect(await (await save(id, 1, [BEACH])).json()).toMatchObject({ missing: [BEACH.hash] });
	});
});

describe("saving what changed", () => {
	const DECK = { title: "Trip", slides: { one: "Sun ".repeat(40), two: "Sea ".repeat(40) } };
	const change = (id: string, [before, after]: [Json, Json], more: object = {}, who = ada) =>
		who.request("PATCH", `/api/work-sessions/${id}`, {
			tool: "slides",
			title: "Trip",
			base: hashOf(JSON.stringify(before)),
			edits: editsBetween(before, after),
			...more,
		});

	it("changes the saved state, its size and its files", async () => {
		const id = crypto.randomUUID();
		await save(id, DECK);
		const next = { ...DECK, slides: { ...DECK.slides, two: `Sand ${DECK.slides.two}` } };
		const answer = await change(id, [DECK, next], { title: "Beach trip", files: [BEACH] });
		expect(answer.status).toBe(200);
		expect(await answer.json()).toMatchObject({
			title: "Beach trip",
			size: JSON.stringify(next).length,
			missing: [BEACH.hash],
		});
		expect(await used()).toBe(JSON.stringify(next).length);
		expect((await ada.json("GET", `/api/work-sessions/${id}`)).state).toEqual(next);
		expect((await change(id, [next, DECK])).status).toBe(200);
		expect((await ada.json("GET", `/api/work-sessions/${id}`)).state).toEqual(DECK);
	});

	it("asks for the whole when the saved state is another, or there is none", async () => {
		const id = crypto.randomUUID();
		expect((await change(id, [DECK, { ...DECK, title: "x" }])).status).toBe(409);
		expect(await ada.json("GET", "/api/work-sessions")).toEqual([]);
		await save(id, { other: true });
		const refused = await change(id, [DECK, { ...DECK, title: "x" }]);
		expect([refused.status, (await refused.json()).error.code]).toEqual([409, "CONFLICT"]);
		expect((await ada.json("GET", `/api/work-sessions/${id}`)).state).toEqual({ other: true });
	});

	it("refuses changes that do not fit, that are none, or to another's session", async () => {
		const id = crypto.randomUUID();
		await save(id, DECK);
		for (const edits of [5, [{ at: ["gone", "deep"], set: 1 }], [{ at: ["title"] }]])
			expect((await change(id, [DECK, DECK], { edits })).status).toBe(400);
		expect((await change(id, [DECK, DECK], { base: 5 })).status).toBe(400);
		expect((await change(id, [DECK, DECK], { tool: "press" })).status).toBe(400);
		const eve = new Browser(api);
		await eve.signUp("Eve");
		expect((await change(id, [DECK, DECK], {}, eve)).status).toBe(404);
		expect((await ada.json("GET", `/api/work-sessions/${id}`)).state).toEqual(DECK);
	});
});
