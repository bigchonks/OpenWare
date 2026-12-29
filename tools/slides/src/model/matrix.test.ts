// @vitest-environment node
import { expect, it } from "vitest";
import { inverted, joined, type Matrix, moved, scaled, scaledAbout, turned } from "./matrix.ts";

/** Where a transform takes a point, rounded. */
function place([a, b, c, d, e, f]: Matrix, x: number, y: number): number[] {
	return [a * x + c * y + e, b * x + d * y + f].map((value) => Math.round(value * 1000) / 1000);
}

it("does one transform after the other", () => {
	expect(place(joined(scaled(2), moved(10, 0)), 3, 4)).toEqual([16, 8]);
	expect(place(joined(moved(10, 0), scaled(2)), 3, 4)).toEqual([26, 8]);
});

it("turns clockwise and flips about a point", () => {
	expect(place(turned(90, 10, 10), 20, 10)).toEqual([10, 20]);
	expect(place(scaledAbout(-1, 1, 10, 10), 20, 15)).toEqual([0, 15]);
});

it("takes a transform back", () => {
	const matrix = joined(turned(30, 5, 6), scaled(2, 3));
	expect(place(joined(matrix, inverted(matrix)), 7, 8)).toEqual([7, 8]);
	expect(inverted([0, 0, 0, 0, 1, 1])).toEqual([0, 0, 0, 0, 1, 1]);
});
