// @vitest-environment node
import { describe, expect, it } from "vitest";
import { cursorAfter } from "./cursor-after.ts";

type Move = Parameters<typeof cursorAfter>[1];

/** Every place the cursor stops at when it moves on from `cursor` until it no longer moves. */
function stops(text: string, move: Omit<Move, "isSelecting"> & { isSelecting?: boolean }) {
	const found: number[] = [];
	let cursor = move.cursor;
	for (;;) {
		const next = cursorAfter(text, { isSelecting: false, ...move, cursor });
		if (next === cursor) return found;
		found.push(next);
		cursor = next;
	}
}

describe("cursorAfter", () => {
	it("moves by whole characters and over a paragraph's end", () => {
		const text = "a👩‍👧\n\ne\u0301";
		expect(stops(text, { cursor: 0, unit: "character", direction: "forward" })).toEqual([
			1, 6, 7, 8, 10,
		]);
		expect(stops(text, { cursor: 10, unit: "character", direction: "back" })).toEqual([
			8, 7, 6, 1, 0,
		]);
	});

	it("moves by words, stopping at each paragraph's ends", () => {
		const text = "One don't  stop\n two";
		expect(stops(text, { cursor: 1, unit: "word", direction: "forward" })).toEqual([
			4, 11, 15, 16, 17, 20,
		]);
		expect(stops(text, { cursor: 20, unit: "word", direction: "back" })).toEqual([
			17, 16, 15, 11, 4, 0,
		]);
	});

	it("moves by paragraphs, and selects them without their end mark", () => {
		const text = "\nab\ncd";
		const forward = { cursor: 0, unit: "paragraph", direction: "forward" } as const;
		expect(stops(text, forward)).toEqual([1, 4, 6]);
		expect(stops(text, { ...forward, isSelecting: true })).toEqual([3, 6]);
		expect(stops(text, { cursor: 5, unit: "paragraph", direction: "back" })).toEqual([4, 1, 0]);
	});

	it("moves to the ends of the text", () => {
		expect(stops("ab\ncd", { cursor: 1, unit: "text", direction: "forward" })).toEqual([5]);
		expect(stops("ab\ncd", { cursor: 4, unit: "text", direction: "back" })).toEqual([0]);
	});
});
