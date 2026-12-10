import { describe, expect, it } from "vitest";
import { selectionMode } from "./selection-mode.ts";

const range = { start: 0.25, end: 0.75 };

describe("selectionMode", () => {
	it("reads the quantities each mode shows", () => {
		expect(selectionMode("start-end").read(range)).toEqual([0.25, 0.75]);
		expect(selectionMode("start-length").read(range)).toEqual([0.25, 0.5]);
		expect(selectionMode("length-end").read(range)).toEqual([0.5, 0.75]);
		expect(selectionMode("length-center").read(range)).toEqual([0.5, 0.5]);
	});

	it("solves the selection from the two values", () => {
		expect(selectionMode("start-length").solve([1, 0.5], 0)).toEqual({ start: 1, end: 1.5 });
		expect(selectionMode("length-end").solve([0.5, 2], 0)).toEqual({ start: 1.5, end: 2 });
		expect(selectionMode("length-center").solve([1, 2], 1)).toEqual({ start: 1.5, end: 2.5 });
	});

	it("moves the other end to a start typed after the end, or an end typed before the start", () => {
		const mode = selectionMode("start-end");
		expect(mode.solve([0.2, 0.1], 0)).toEqual({ start: 0.2, end: 0.2 });
		expect(mode.solve([0.2, 0.1], 1)).toEqual({ start: 0.1, end: 0.1 });
	});
});
