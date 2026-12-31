import {
	CLOSED,
	type FromRoom,
	type LiveFile,
	type ShareRole,
	type ToRoom,
} from "@openware/platform/live-messages";
import { editsBetween, type Json, withEdits } from "@openware/platform/state-edits";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	type Keeper,
	LIVE_LIMIT,
	type Position,
	Room,
	readMessage,
	type SaveResult,
	type Stored,
} from "../src/live/room.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

/** The account a room saves to. */
function account(state: Json = { text: "start" }) {
	const files = [{ path: "a.png", hash: "h", size: 1 }];
	const stored: Stored = { state, title: "Trip", files, modifiedAt: 1 };
	const saves: { text: string; title: string; files?: unknown[] }[] = [];
	let position: Position | undefined;
	let answer: SaveResult | undefined;
	let gone = false;
	const keeper: Keeper = {
		retries: [10, 10],
		load: async () => (gone ? null : { ...stored }),
		async save({ text, title, modifiedAt, files: kept }) {
			if (answer !== undefined) return answer;
			if (modifiedAt !== stored.modifiedAt) return { result: "changed" };
			saves.push({ text, title, ...(kept === undefined ? {} : { files: kept }) });
			Object.assign(stored, { state: JSON.parse(text), title, modifiedAt: modifiedAt + 1 });
			return { result: "saved", modifiedAt: stored.modifiedAt };
		},
		position: async () => position,
		setPosition: async (next) => {
			position = next;
		},
	};
	return {
		keeper,
		stored,
		saves,
		answerWith: (next?: SaveResult) => (answer = next),
		remove: () => (gone = true),
		position: () => position,
	};
}

/** A page as the shell runs it: it keeps the document and sends changes to the latest version. */
function page(room: Room, id: string, role: ShareRole = "edit", person = id) {
	const heard: FromRoom[] = [];
	const closed: number[] = [];
	let have: { version: number; mark: string; state: Json } | undefined;
	room.join({
		id,
		person,
		name: id,
		role,
		colour: room.colourFor(person),
		send(text) {
			const message = JSON.parse(text) as FromRoom;
			heard.push(message);
			if (message.type === "welcome")
				have = {
					version: message.version,
					mark: message.mark,
					state: message.state ?? (have?.state as Json),
				};
			if (message.type === "edit" && have !== undefined)
				have = {
					version: message.version,
					mark: message.mark,
					state: withEdits(have.state, message.edits),
				};
			if (message.type === "taken" && have !== undefined) Object.assign(have, message);
		},
		close(code) {
			closed.push(code);
			void room.leave(id);
		},
	});
	const say = (message: ToRoom) => room.message(id, JSON.stringify(message));
	return {
		heard,
		closed,
		say,
		last: () => heard.at(-1),
		state: () => have?.state,
		version: () => have?.version ?? 0,
		hello: (known?: { version: number; mark: string }) =>
			say(known === undefined ? { type: "hello" } : { type: "hello", have: known }),
		async change(state: Json, more: { title?: string; files?: LiveFile[] } = {}) {
			const edits = editsBetween(have?.state as Json, state);
			const base = have?.version ?? 0;
			await say({ type: "edit", base, mark: `m${base}`, edits, title: "Trip", files: [], ...more });
			if (heard.at(-1)?.type === "taken" && have !== undefined) have.state = state;
		},
	};
}

async function two(state?: Json) {
	const cloud = account(state);
	const room = new Room(cloud.keeper);
	const [ada, grace] = [page(room, "ada"), page(room, "grace")];
	await ada.hello();
	await grace.hello();
	return { cloud, room, ada, grace };
}

describe("a live room", () => {
	it("gives the document, passes each change on and says who is there", async () => {
		const { ada, grace } = await two();
		expect(ada.heard[1]).toMatchObject({
			type: "people",
			people: [{ id: "ada" }, { id: "grace" }],
		});
		expect(grace.state()).toEqual({ text: "start" });
		await ada.change({ text: "by ada" });
		expect(ada.last()?.type).toBe("taken");
		expect(grace.state()).toEqual({ text: "by ada" });
		expect(grace.version()).toBe(ada.version());
		await grace.change({ text: "by grace" });
		expect(ada.state()).toEqual({ text: "by grace" });
	});

	it("gives each person a colour of their own, the same in all their pages", async () => {
		const { room, ada, grace } = await two();
		const again = page(room, "ada 2", "edit", "ada");
		page(room, "alan");
		const people = again.heard.findLast((message) => message.type === "people");
		expect(people?.people.map(({ id, colour }) => [id, colour])).toEqual([
			["ada", 0],
			["grace", 1],
			["ada 2", 0],
			["alan", 2],
		]);
		await room.leave("grace");
		page(room, "edsger");
		const now = ada.heard.findLast((message) => message.type === "people");
		expect(now?.people.find(({ id }) => id === "edsger")?.colour).toBe(1);
		expect(grace.closed).toEqual([]);
	});

	it("passes on where an editor is, to everyone else, and keeps nothing of it", async () => {
		const { cloud, room, ada, grace } = await two();
		const count = ada.heard.length;
		await ada.say({ type: "place", place: { slide: "a" } });
		expect(grace.last()).toEqual({ type: "place", id: "ada", place: { slide: "a" } });
		expect(ada.heard).toHaveLength(count);
		await room.settle();
		expect(cloud.saves).toEqual([]);
		const alan = page(room, "alan", "view");
		await alan.hello();
		await alan.say({ type: "place", place: "here" });
		expect(alan.closed).toEqual([CLOSED.refused]);
		expect(grace.last()?.type).toBe("people");
		await grace.say({ type: "place", place: "x".repeat(5_000) });
		expect(grace.closed).toEqual([CLOSED.refused]);
	});

	it("takes only changes to the latest version, and saves what it took", async () => {
		const { cloud, ada, grace } = await two();
		const old = grace.version();
		await ada.change({ text: "first" });
		const count = grace.heard.length;
		await grace.say({ type: "edit", base: old, mark: "x", edits: [], title: "Trip", files: [] });
		expect(grace.heard).toHaveLength(count);
		await grace.say({
			type: "edit",
			base: old + 9,
			mark: "x",
			edits: [],
			title: "Trip",
			files: [],
		});
		expect(grace.last()).toMatchObject({ type: "welcome", state: { text: "first" } });
		await grace.say({
			type: "edit",
			base: grace.version(),
			mark: "x",
			edits: [{ at: ["no", "such"], set: 1 }],
			title: "Trip",
			files: [],
		});
		expect(grace.last()).toMatchObject({ type: "welcome", state: { text: "first" } });
		expect(cloud.saves).toEqual([]);
		await vi.advanceTimersByTimeAsync(3000);
		expect(cloud.saves).toEqual([{ text: '{"text":"first"}', title: "Trip" }]);
		await vi.advanceTimersByTimeAsync(60_000);
		expect(cloud.saves).toHaveLength(1);
	});

	it("lets viewers look and not change", async () => {
		const cloud = account();
		const room = new Room(cloud.keeper);
		const [ada, viewer] = [page(room, "ada"), page(room, "viewer", "view")];
		await ada.hello();
		await viewer.hello();
		await ada.change({ text: "new" });
		expect(viewer.state()).toEqual({ text: "new" });
		await viewer.change({ text: "never" });
		expect(viewer.closed).toEqual([CLOSED.refused]);
		expect(ada.state()).toEqual({ text: "new" });
	});

	it("saves when the last one leaves, with the files the document still has", async () => {
		const { cloud, room, ada, grace } = await two({ text: "start", picture: "a.png" });
		await ada.change(
			{ text: "start", picture: "a.png", more: "b.png" },
			{ title: "New title", files: [{ path: "b.png", hash: "i", size: 2 }] },
		);
		expect(grace.last()).toMatchObject({ title: "New title", files: [{ path: "b.png" }] });
		await grace.change({ text: "no first picture", more: "b.png" });
		await room.leave("ada");
		expect(cloud.saves).toEqual([]);
		await room.leave("grace");
		expect(cloud.saves).toMatchObject([
			{ title: "Trip", files: [{ path: "b.png", hash: "i", size: 2 }] },
		]);
		expect(cloud.stored.state).toEqual({ text: "no first picture", more: "b.png" });
	});

	it("goes on where a page left off, and sends the document only when it changed", async () => {
		const { cloud, room, ada } = await two();
		await ada.change({ text: "one" });
		const left = { version: ada.version(), mark: "" };
		const known = ada.last() as { mark: string };
		left.mark = known.mark;
		await room.leave("ada");
		await room.leave("grace");
		const later = new Room(cloud.keeper);
		const back = page(later, "back");
		await back.hello(left);
		expect(back.last()).toMatchObject({ type: "welcome", version: left.version });
		expect(back.last()).not.toHaveProperty("state");
		// Somebody saved it outside the room since.
		await later.leave("back");
		Object.assign(cloud.stored, { state: { text: "outside" }, modifiedAt: 99 });
		const again = page(new Room(cloud.keeper), "again");
		await again.hello(left);
		expect(again.last()).toMatchObject({ version: left.version + 1, state: { text: "outside" } });
	});

	it("gets back from a page what it lost when it ended before saving", async () => {
		const { cloud, ada } = await two();
		await ada.change({ text: "not saved yet" });
		const { mark } = ada.last() as { mark: string };
		const next = new Room(cloud.keeper);
		const [other, back] = [page(next, "other"), page(next, "ada")];
		await other.hello();
		expect(other.state()).toEqual({ text: "start" });
		await back.hello({ version: ada.version(), mark });
		expect(back.last()).toEqual({ type: "send" });
		await back.say({
			type: "whole",
			version: ada.version(),
			mark,
			state: { text: "not saved yet" },
			title: "Trip",
		});
		expect(other.state()).toEqual({ text: "not saved yet" });
		await vi.advanceTimersByTimeAsync(3000);
		expect(cloud.stored.state).toEqual({ text: "not saved yet" });
	});

	it("says whether it took a change that a page heard nothing of, also after a sleep", async () => {
		const { cloud, room, ada, grace } = await two();
		const have = { version: ada.version(), mark: "old" };
		await ada.change({ text: "arrived" });
		const { mark } = ada.last() as { mark: string };
		await ada.say({ type: "hello", have, sent: mark });
		expect(ada.last()).toMatchObject({ took: have.version + 1, state: { text: "arrived" } });
		await ada.say({ type: "hello", have, sent: "never arrived" });
		expect(ada.last()).not.toHaveProperty("took");
		await room.leave("ada");
		await room.leave("grace");
		const back = page(new Room(cloud.keeper), "back");
		await back.say({ type: "hello", have, sent: mark });
		expect(back.last()).toMatchObject({ took: have.version + 1 });
		expect(grace.closed).toEqual([]);
	});

	it("merges what was saved outside it while it was open", async () => {
		const { cloud, ada, grace } = await two({ a: "one", b: "two" });
		await ada.change({ a: "ONE", b: "two" });
		Object.assign(cloud.stored, { state: { a: "one", b: "TWO" }, modifiedAt: 50 });
		await vi.advanceTimersByTimeAsync(6100);
		for (const { state } of [ada, grace]) expect(state()).toEqual({ a: "ONE", b: "TWO" });
		expect(cloud.stored.state).toEqual({ a: "ONE", b: "TWO" });
	});

	it("says why it cannot save, and that it can again", async () => {
		const { cloud, ada, grace } = await two();
		cloud.answerWith({ result: "refused", message: "Full", later: false });
		await ada.change({ text: "more" });
		await vi.advanceTimersByTimeAsync(3000);
		expect(grace.last()).toEqual({ type: "problem", message: "Full" });
		cloud.answerWith();
		await vi.advanceTimersByTimeAsync(30_000);
		expect(grace.last()).toEqual({ type: "problem", message: null });
		expect(cloud.stored.state).toEqual({ text: "more" });
		await ada.change({ text: "x".repeat(LIVE_LIMIT) });
		await vi.advanceTimersByTimeAsync(3000);
		expect(ada.last()).toMatchObject({ type: "problem", message: /too large/ });
	});

	it("tries again to save when everybody has left", async () => {
		const { cloud, room, ada } = await two();
		await ada.change({ text: "kept" });
		cloud.answerWith({ result: "refused", message: "Down", later: true });
		await room.leave("grace");
		const left = room.leave("ada");
		await vi.advanceTimersByTimeAsync(5);
		cloud.answerWith();
		await vi.advanceTimersByTimeAsync(20);
		await left;
		expect(cloud.stored.state).toEqual({ text: "kept" });
	});

	it("ends for everyone when the document is gone, and for guests when access changes", async () => {
		const { cloud, room, ada, grace } = await two();
		room.accessChanged("ada");
		expect([ada.closed, grace.closed]).toEqual([[], [CLOSED.access]]);
		cloud.remove();
		cloud.answerWith({ result: "gone" });
		await ada.change({ text: "late" });
		await vi.advanceTimersByTimeAsync(3000);
		expect(ada.closed).toEqual([CLOSED.gone]);
		const late = page(new Room(cloud.keeper), "late");
		await late.hello();
		expect(late.closed).toEqual([CLOSED.gone]);
	});

	it("ends the connection of a page that sends nonsense or far too much", async () => {
		const { room, ada, grace } = await two();
		await room.message("grace", "{");
		expect(grace.closed).toEqual([CLOSED.refused]);
		for (let count = 0; count < 201; count += 1) await ada.hello();
		expect(ada.closed).toEqual([CLOSED.refused]);
	});
});

it("reads only the messages there are", () => {
	const edit = { type: "edit", base: 1, mark: "a", edits: [], title: "Trip", files: [] };
	expect(readMessage(JSON.stringify(edit))).toEqual(edit);
	for (const change of [
		{ base: "1" },
		{ mark: "" },
		{ edits: [{ at: 3 }] },
		{ title: "" },
		{ title: "x".repeat(121) },
		{ files: [{ path: 1 }] },
		{ type: "other" },
	])
		expect(readMessage(JSON.stringify({ ...edit, ...change }))).toBeUndefined();
	expect(readMessage('{"type":"hello","have":{"version":1}}')).toBeUndefined();
	expect(readMessage('{"type":"whole","version":1,"mark":"a","title":"t"}')).toBeUndefined();
});
