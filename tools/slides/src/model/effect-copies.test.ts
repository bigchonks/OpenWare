// @vitest-environment node
import { describe, expect, it } from "vitest";
import { reflectionFade, reflectionMatrix, shadowMatrix } from "./effect-copies.ts";
import type { Matrix } from "./matrix.ts";
import type { Reflection, Shadow } from "./visual-effects.ts";

const SIZE = { width: 100, height: 40 };

const SHADOW: Shadow = {
	isInner: false,
	colour: { hex: "#000000", theme: null, transparency: 60 },
	blur: 0,
	distance: 10,
	angle: 90,
	scaleX: 1,
	scaleY: 1,
	skewX: 0,
	skewY: 0,
	anchor: "ctr",
	turns: false,
};

const REFLECTION: Reflection = {
	blur: 0,
	distance: 0,
	startOpacity: 0.5,
	endOpacity: 0,
	share: 0.5,
	turns: false,
};

/** Where a transform takes a point, without the smallest fractions. */
function taken([a, b, c, d, e, f]: Matrix, x: number, y: number): number[] {
	return [a * x + c * y + e, b * x + d * y + f].map((each) => Math.round(each * 1000) / 1000 + 0);
}

describe("shadowMatrix", () => {
	it("moves the shadow down the slide however the object is turned", () => {
		expect(taken(shadowMatrix(SIZE, SHADOW, 0), 0, 0)).toEqual([0, 10]);
		// An object turned a quarter clockwise has the slide's lower side at its right.
		expect(taken(shadowMatrix(SIZE, SHADOW, 90), 0, 0)).toEqual([10, 0]);
		expect(taken(shadowMatrix(SIZE, { ...SHADOW, turns: true }, 90), 0, 0)).toEqual([0, 10]);
	});

	it("scales the shadow about its anchor", () => {
		const large = { ...SHADOW, distance: 0, scaleX: 2, scaleY: 2, anchor: "tl" };
		expect(taken(shadowMatrix(SIZE, large, 0), 0, 0)).toEqual([0, 0]);
		expect(taken(shadowMatrix(SIZE, large, 0), 100, 40)).toEqual([200, 80]);
	});
});

describe("reflections", () => {
	it("mirror the object at its lower edge", () => {
		const matrix = reflectionMatrix(SIZE, REFLECTION, 0);
		expect(taken(matrix, 0, 40)).toEqual([0, 40]);
		expect(taken(matrix, 0, 0)).toEqual([0, 80]);
	});

	it("leave the gap that their distance gives", () => {
		expect(taken(reflectionMatrix(SIZE, { ...REFLECTION, distance: 6 }, 0), 0, 40)).toEqual([
			0, 46,
		]);
	});

	it("fade over their share of the object as it stands on the slide", () => {
		expect(reflectionFade(SIZE, REFLECTION, 0)).toEqual({ turn: 0, edge: 20, length: 20 });
		const { edge, length } = reflectionFade(SIZE, REFLECTION, 90);
		expect(edge).toBeCloseTo(50);
		expect(length).toBeCloseTo(50);
	});
});
