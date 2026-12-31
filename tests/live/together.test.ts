import type { JsonValue, OtherPerson } from "@openware/tool-sdk";
import { expect, it, vi } from "vitest";
import { LiveSession } from "../../apps/shell/src/services/live-session.ts";
import { createFollowing } from "../../packages/tool-sdk/src/following.ts";
import {
	type Keeper,
	type Position,
	Room,
	type Stored,
} from "../../services/accounts/src/live/room.ts";

// Several people edit one document at once: each has the SDK's part of an app and the shell's part of
// a page, and all share one live room. Messages take a while and connections are lost. In the end
// everyone has the same document with everything anyone put in it, and so has the account.

/** Numbers that look random and are the same in every run. */
function dice(seed: number) {
	let state = seed;
	return (sides: number) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >> 8) % sides;
	};
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type Doc = { list: { id: string }[]; text: string };
const START: Doc = { list: [{ id: "start" }], text: "start" };

function account() {
	const stored: Stored = { state: START, title: "Trip", files: [], modifiedAt: 1 };
	let position: Position | undefined;
	const keeper: Keeper = {
		load: async () => ({ ...stored }),
		async save({ text, modifiedAt }) {
			if (modifiedAt !== stored.modifiedAt) return { result: "changed" };
			Object.assign(stored, { state: JSON.parse(text), modifiedAt: modifiedAt + 1 });
			return { result: "saved", modifiedAt: stored.modifiedAt };
		},
		position: async () => position,
		setPosition: async (next) => {
			position = next;
		},
	};
	return { keeper, stored };
}

/** Connections to a room that take their time and can be cut. */
function network(room: Room, roll: (sides: number) => number) {
	const cuts = new Set<() => void>();
	let count = 0;
	/** Hands messages over in their order, each after a moment, while the line is open. */
	const line = (open: () => boolean, take: (text: string) => unknown) => {
		let last: Promise<unknown> = Promise.resolve();
		return (text: string) => {
			const moment = roll(4);
			last = last.then(() => wait(moment)).then(() => (open() ? take(text) : undefined));
		};
	};
	function connect(): WebSocket {
		count += 1;
		const id = `page ${count}`;
		let open = true;
		const isOpen = () => open;
		const socket = {
			readyState: 0,
			onopen: () => {},
			onmessage: (_: { data: string }) => {},
			onclose: (_: { code: number }) => {},
			send: line(isOpen, (text) => room.message(id, text)),
			close: () => cut(),
		};
		const cut = () => {
			if (!open) return;
			open = false;
			socket.readyState = 3;
			cuts.delete(cut);
			void room.leave(id);
			setTimeout(() => socket.onclose({ code: 1006 }), 1);
		};
		cuts.add(cut);
		setTimeout(() => {
			if (!open) return;
			socket.readyState = 1;
			const send = line(isOpen, (data) => socket.onmessage({ data }));
			room.join({ id, person: id, name: id, role: "edit", colour: 0, close: cut, send });
			socket.onopen();
		}, 1);
		return socket as unknown as WebSocket;
	}
	return { connect, cutOne: () => [...cuts][roll(cuts.size)]?.() };
}

/** One person's page with an app in it. */
function page(connect: () => WebSocket, roll: (sides: number) => number) {
	let doc = structuredClone(START);
	let others: OtherPerson[] = [];
	let isAhead = false;
	const listeners: ((change: never) => void)[] = [];
	const live = new LiveSession({
		connect,
		base: structuredClone(START) as JsonValue,
		sendFiles: async () => {
			await wait(roll(3));
			return [];
		},
		allowed: async () => true,
		tell(change) {
			const copy = structuredClone(change) as never;
			setTimeout(() => {
				for (const listener of listeners) listener(copy);
			}, 0);
		},
		place: null,
		onPlaces(people) {
			others = people;
			// A place names what is in the document by then.
			const has = new Set(doc.list.map(({ id }) => id));
			isAhead ||= people.some(({ place }) => place !== null && !has.has(String(place)));
		},
		onTitle: () => {},
		onPeople: () => {},
		onRole: () => {},
		onFiles: () => {},
		onStatus: () => {},
		onEnd: () => {},
	});
	const following = createFollowing({
		on(_, listener) {
			listeners.push(listener as (change: never) => void);
			return () => {};
		},
		async request(_, params) {
			const { state, version } = structuredClone(params) as { state: JsonValue; version?: number };
			await wait(0);
			live.save(state, "Trip", version);
			return null as never;
		},
	});
	following.follow({
		current: () => doc,
		apply(state, current) {
			if (current !== doc) return false;
			doc = state as Doc;
			return true;
		},
	});
	let placed: string | null = null;
	return {
		live,
		doc: () => doc,
		put(id: string) {
			const list = doc.list.toSpliced(roll(doc.list.length + 1), 0, { id });
			doc = { list, text: `${doc.text} ${id}` };
			void following.save(doc);
			live.showPlace(id);
			placed = id;
		},
		placed: () => placed,
		others: () => others,
		isAhead: () => isAhead,
	};
}

async function editTogether(seed: number, people: number): Promise<void> {
	const roll = dice(seed);
	const { keeper, stored } = account();
	const room = new Room(keeper);
	const { connect, cutOne } = network(room, roll);
	const pages = Array.from({ length: people }, () => page(connect, roll));
	const made = ["start"];
	for (let step = 0; step < 40; step += 1) {
		const who = roll(people);
		made.push(`w${who}-${step}`);
		pages[who]?.put(`w${who}-${step}`);
		if (roll(12) === 0) cutOne();
		await wait(roll(6));
	}
	const everything = made.toSorted();
	await vi.waitFor(
		() => {
			for (const { doc } of pages) {
				expect(doc(), `seed ${seed}`).toEqual(pages[0]?.doc());
				expect(
					doc()
						.list.map(({ id }) => id)
						.toSorted(),
					`seed ${seed}`,
				).toEqual(everything);
				expect(doc().text.split(" ").toSorted(), `seed ${seed}`).toEqual(everything);
			}
			// And everybody sees where everybody else is.
			for (const one of pages) {
				const shown = one.others().map(({ place }) => place);
				const expected = pages.filter((other) => other !== one).map((other) => other.placed());
				expect(shown.toSorted(), `seed ${seed}`).toEqual(expected.toSorted());
			}
		},
		{ timeout: 20_000, interval: 50 },
	);
	for (const { live } of pages) live.close();
	await room.settle();
	expect(stored.state, `seed ${seed}`).toEqual(pages[0]?.doc());
}

it("ends with everybody's work in everybody's document", { timeout: 60_000 }, async () => {
	vi.stubGlobal("window", new EventTarget());
	await Promise.all(
		Array.from({ length: 24 }, (_, index) => editTogether(index + 1, 2 + (index % 3))),
	);
	vi.unstubAllGlobals();
});

it("waits for the welcome before it takes a change of somebody else", () => {
	vi.stubGlobal("window", new EventTarget());
	const socket = {
		readyState: 1,
		onopen: () => {},
		onmessage: (_: { data: string }) => {},
		send: () => {},
		close: () => {},
	};
	const { live, others } = page(
		() => socket as unknown as WebSocket,
		() => 0,
	);
	const hear = (message: object) => socket.onmessage({ data: JSON.stringify(message) });
	const about = { title: "Trip", files: [] };
	const people = ["me", "Grace"].map((id, colour) => {
		return { id, person: id, name: id, role: "edit", colour };
	});
	const welcome = { type: "welcome", you: "me", role: "edit", people, ...about };
	hear({ ...welcome, version: 1, mark: "a", state: { text: "start" } });
	expect(others()).toEqual([{ id: "Grace", name: "Grace", colour: "#0b7285", place: null }]);

	// The connection is lost and back, and the page missed the change that made version 2.
	live.again();
	const edits = [{ at: ["text"], set: "late" }];
	hear({ type: "edit", version: 3, mark: "c", edits, ...about });
	expect(live.shared()).toEqual({ text: "start" });
	hear({ ...welcome, version: 3, mark: "c", state: { text: "late", more: "too" } });
	expect(live.shared()).toEqual({ text: "late", more: "too" });
	live.close();
	vi.unstubAllGlobals();
});
