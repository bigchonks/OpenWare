// @vitest-environment node
import { expect, it } from "vitest";
import { gridPitch } from "./grid-pitch.ts";

it("draws every line that has room, and else every second or fourth", () => {
	expect(gridPitch(10, 2)).toBe(20);
	expect(gridPitch(6, 0.5)).toBe(6);
	expect(gridPitch(6, 0.25)).toBe(6);
	expect(gridPitch(6, 0)).toBeGreaterThan(0);
});
