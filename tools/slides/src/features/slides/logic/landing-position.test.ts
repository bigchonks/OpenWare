// @vitest-environment node
import { expect, it } from "vitest";
import { landingPosition } from "./landing-position.ts";

it("counts the places that moved slides leave, and not those of copied ones", () => {
	const selected = [true, false, true, false];
	expect(landingPosition(0, selected, false)).toBe(1);
	expect(landingPosition(4, selected, false)).toBe(3);
	expect(landingPosition(4, selected, true)).toBe(5);
});
