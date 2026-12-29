// @vitest-environment node
import { expect, it } from "vitest";
import { evenSize } from "./even-size.ts";

const before = { width: 200, height: 100 };

it("takes the larger change for both sides", () => {
	expect(evenSize({ width: 300, height: 110 }, before)).toEqual({ width: 300, height: 150 });
	expect(evenSize({ width: 190, height: 50 }, before)).toEqual({ width: 100, height: 50 });
});

it("keeps each side's flip", () => {
	expect(evenSize({ width: -400, height: 90 }, before)).toEqual({ width: -400, height: 200 });
});

it("keeps a level line level", () => {
	const line = { width: 100, height: 0 };
	expect(evenSize({ width: 150, height: 30 }, line)).toEqual({ width: 150, height: 0 });
});
