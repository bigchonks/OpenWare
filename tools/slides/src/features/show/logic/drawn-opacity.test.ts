import { expect, it } from "vitest";
import { drawnOpacity } from "./drawn-opacity.ts";

const fade = { isEntrance: true, isExit: false, fades: true, start: 0, duration: 0.5 };
const appear = { ...fade, fades: false, duration: 0 };
const fadeOut = { ...fade, isEntrance: false, isExit: true };

it("shows an object without effects", () => {
	expect(drawnOpacity([])).toBe(1);
});

it("hides an object until its entrance plays, and fades it in", () => {
	expect(drawnOpacity([{ ...fade, elapsed: null }])).toBe(0);
	expect(drawnOpacity([{ ...fade, elapsed: 0.25 }])).toBe(0.5);
	expect(drawnOpacity([{ ...fade, elapsed: 0.5 }])).toBe(1);
	expect(drawnOpacity([{ ...appear, elapsed: 0 }])).toBe(1);
});

it("keeps an effect waiting until its start", () => {
	expect(drawnOpacity([{ ...appear, start: 1, elapsed: 0.5 }])).toBe(0);
	expect(drawnOpacity([{ ...appear, start: 1, elapsed: 1 }])).toBe(1);
});

it("fades an object out by its exit, which one without an entrance shows until then", () => {
	expect(drawnOpacity([{ ...fadeOut, elapsed: null }])).toBe(1);
	expect(drawnOpacity([{ ...fadeOut, elapsed: 0.125 }])).toBe(0.75);
	expect(
		drawnOpacity([
			{ ...fade, elapsed: Number.POSITIVE_INFINITY },
			{ ...fadeOut, elapsed: 2 },
		]),
	).toBe(0);
});
