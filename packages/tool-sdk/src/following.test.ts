import { describe, expect, it, vi } from "vitest";
import { createFollowing } from "./following.ts";
import { createFakePlatform } from "./testing/index.ts";
import type { JsonValue } from "./types.ts";

type Words = { [name: string]: string };
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

/** An app whose document is words by name, which it shows and saves whole. */
function app(start: Words = { a: "one" }, opens: (state: Words) => boolean = () => true) {
	const platform = createFakePlatform({ sessionState: start });
	const shown: Words[] = [];
	let now = start;
	const { session } = platform.openware;
	const stop = session.follow({
		current: () => now,
		apply(state, current) {
			if (current !== now) return false;
			if (!opens(state as Words)) return false;
			now = state as Words;
			shown.push(now);
			return true;
		},
	});
	const edit = (change: Words) => {
		now = { ...now, ...change };
		return session.save(now);
	};
	const others = (change: Words) =>
		platform.othersChange((state) => ({ ...(state as Words), ...change }));
	return {
		platform,
		shown,
		edit,
		others,
		stop,
		now: () => now,
		saves: () => platform.sessionSaves,
	};
}

describe("a followed document", () => {
	it("shows what others change with what the person has not saved, and saves that", async () => {
		const { shown, edit, others, saves, now, platform } = app();
		void edit({ b: "mine" });
		others({ c: "theirs" });
		await settled();
		expect(now()).toEqual({ a: "one", b: "mine", c: "theirs" });
		expect(shown).toHaveLength(1);
		expect(platform.sessionState).toEqual(now());
		await edit({ b: "more" });
		await settled();
		expect(saves().at(-1)).toMatchObject({ state: now(), version: expect.any(Number) });
		expect(platform.sessionState).toEqual(now());
	});

	it("shows nothing and saves nothing when the change is already in it", async () => {
		const { shown, others, saves } = app();
		others({});
		await settled();
		expect([shown, saves()]).toEqual([[], []]);
	});

	it("asks again when the document changed meanwhile, and keeps that change", async () => {
		let busy = 2;
		const held = app({ a: "one" }, () => {
			if (busy === 0) return true;
			busy -= 1;
			void held.edit({ typed: `letter ${busy}` });
			return false;
		});
		held.others({ c: "theirs" });
		await settled();
		expect(held.now()).toEqual({ a: "one", typed: "letter 0", c: "theirs" });
		expect(held.platform.sessionState).toEqual(held.now());
	});

	it("shows everyone's document when the merged one does not open", async () => {
		const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
		const held = app({ a: "one" }, (state) => {
			if (state.b !== undefined && state.c !== undefined) throw new Error("broken");
			return true;
		});
		void held.edit({ b: "mine" });
		// The save is on its way while the other change comes.
		held.platform.sessionState = { a: "one" };
		held.others({ c: "theirs" });
		await settled();
		expect(held.now()).toEqual({ a: "one", c: "theirs" });
		quiet.mockRestore();
	});

	it("shows a person who can only view the document as it is, without what they changed", async () => {
		const start = { a: "one" };
		const listeners: ((change: never) => void)[] = [];
		const sent: unknown[] = [];
		const { follow } = createFollowing({
			on(_, listener) {
				listeners.push(listener as (change: never) => void);
				return () => {};
			},
			request: async (_, params) => sent.push(params) as never,
		});
		let now: Words = start;
		follow({
			current: () => now,
			apply(state) {
				now = state as Words;
				return true;
			},
		});
		now = { a: "scribbles", b: "more" };
		const change = { version: 1, state: { a: "two" }, own: false, base: start, viewing: true };
		for (const listener of listeners) listener(change as never);
		await settled();
		expect([now, sent]).toEqual([{ a: "two" }, []]);
	});

	it("takes many changes in as one, and none after it ends", async () => {
		const { shown, others, stop, now } = app();
		for (const letter of "bcdef") others({ [letter]: letter });
		await settled();
		expect(Object.keys(now()).join("")).toBe("abcdef");
		expect(shown.length).toBeLessThan(5);
		stop();
		others({ z: "late" });
		await settled();
		expect(now()).not.toHaveProperty("z");
	});
});

/** Numbers that look random and are the same in every run. */
function dice(seed: number) {
	let state = seed;
	return (sides: number) => {
		state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
		return (state >> 8) % sides;
	};
}

it("ends with every change of everyone, whatever the order they come in", async () => {
	for (let seed = 1; seed <= 40; seed += 1) {
		const roll = dice(seed);
		const { platform, edit, others, now } = app({});
		const made: Words = {};
		for (let step = 0; step < 30; step += 1) {
			const change = { [`k${step}`]: `v${step}` };
			Object.assign(made, change);
			if (roll(2) === 0) others(change);
			else void edit(change);
			if (roll(3) === 0) await new Promise((resolve) => setTimeout(resolve, roll(3)));
		}
		await settled();
		expect(now() as JsonValue, `seed ${seed}`).toEqual(made);
		expect(platform.sessionState, `seed ${seed}`).toEqual(made);
	}
});
