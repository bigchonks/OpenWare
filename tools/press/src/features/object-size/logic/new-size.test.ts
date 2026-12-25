import { expect, test } from "vitest";
import { newSize } from "./new-size.ts";

const from = { width: 200, height: 100 };
const usual = { from, basis: from, isReset: false, keepsRatio: false };

test("Sides that are not asked for are left as they are", () => {
	expect(newSize({ ...usual, asked: {} })).toEqual({ width: undefined, height: undefined });
	expect(newSize({ ...usual, asked: { width: 50 } })).toEqual({ width: 50, height: undefined });
});

test("With the ratio kept, one side alone sets the other, and two sides are both taken", () => {
	const kept = { ...usual, keepsRatio: true };
	expect(newSize({ ...kept, asked: { width: 50 } })).toEqual({ width: 50, height: 25 });
	expect(newSize({ ...kept, asked: { scaleHeight: 50 } })).toEqual({ width: 100, height: 50 });
	expect(newSize({ ...kept, asked: { width: 50, height: 50 } })).toEqual({ width: 50, height: 50 });
});

test("A level line has no ratio to keep", () => {
	const line = { ...usual, from: { width: 200, height: 0 }, keepsRatio: true };
	expect(newSize({ ...line, asked: { height: 10 } })).toEqual({ width: undefined, height: 10 });
	expect(newSize({ ...line, asked: { width: 50 } })).toEqual({ width: 50, height: 0 });
});

test("A reset gives both sides back unless they are asked for", () => {
	const reset = { ...usual, isReset: true };
	expect(newSize({ ...reset, asked: {} })).toEqual(from);
	expect(newSize({ ...reset, asked: { width: 50 } })).toEqual({ width: 50, height: 100 });
});
