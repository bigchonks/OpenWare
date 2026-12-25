import { expect, test } from "vitest";
import { angleTo } from "./angle-to.ts";

const frame = { left: 100, top: 200, width: 150, height: 100, rotation: 40 };

test("Counts the angle clockwise from straight up", () => {
	expect(angleTo(frame, { x: 175, y: 100 })).toBeCloseTo(0);
	expect(angleTo(frame, { x: 275, y: 250 })).toBeCloseTo(90);
	expect(angleTo(frame, { x: 175, y: 400 })).toBeCloseTo(180);
	expect(angleTo(frame, { x: 75, y: 250 })).toBeCloseTo(270);
});

test("Is straight up at the middle itself", () => {
	expect(angleTo(frame, { x: 175, y: 250 })).toBe(0);
});
