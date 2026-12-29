// @vitest-environment node
import { expect, it } from "vitest";
import { turnToward } from "./turn-toward.ts";

const upright = { centre: { x: 100, y: 100 }, rotation: 0 };

it("turns the top toward the point, clockwise from straight up", () => {
	expect(turnToward(upright, { x: 100, y: 20 }, false)).toBeCloseTo(0);
	expect(turnToward(upright, { x: 180, y: 100 }, false)).toBeCloseTo(90);
	expect(turnToward({ ...upright, rotation: 30 }, { x: 180, y: 100 }, false)).toBeCloseTo(60);
});

it("ends at a multiple of 15 degrees when it snaps", () => {
	const turned = { ...upright, rotation: 10 };
	expect(turnToward(turned, { x: 177, y: 36 }, true)).toBeCloseTo(35);
});

it("does not turn toward its own centre", () => {
	expect(turnToward({ ...upright, rotation: 10 }, upright.centre, true)).toBe(0);
});
