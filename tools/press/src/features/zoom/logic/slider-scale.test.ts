import { expect, test } from "vitest";
import { sliderScale } from "./slider-scale.ts";

const scale = sliderScale([10, 100, 500]);

test("The ends and the middle of the slider are the least, the middle and the most zoom", () => {
	expect([-1, 0, 1].map(scale.percentAt)).toEqual([10, 100, 500]);
	expect([10, 100, 500].map(scale.placeOf)).toEqual([-1, 0, 1]);
});

test("Every whole per cent comes back from its place", () => {
	for (let percent = 10; percent <= 500; percent += 1) {
		expect(scale.percentAt(scale.placeOf(percent))).toBe(percent);
	}
});
