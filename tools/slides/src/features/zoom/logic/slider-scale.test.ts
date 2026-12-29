// @vitest-environment node
import { expect, it } from "vitest";
import { sliderScale } from "./slider-scale.ts";

const scale = sliderScale([10, 100, 400]);

it("has 10 % at its left end, 100 % in its middle and 400 % at its right end", () => {
	expect([10, 100, 400].map(scale.placeOf)).toEqual([0, 50, 100]);
	expect([0, 50, 100].map(scale.percentAt)).toEqual([10, 100, 400]);
});

it("gives another zoom at each place", () => {
	const zooms = Array.from({ length: 101 }, (_, place) => scale.percentAt(place));
	expect(new Set(zooms).size).toBe(101);
});
