import { expect, test } from "vitest";
import { snappedPosition } from "./snapped-position.ts";

/** A quarter of a centimetre. */
const QUARTER = 72 / 2.54 / 4;
const EDGES = { least: -72, most: 523 };

test("A position snaps to quarters of a centimetre", () => {
	expect(snappedPosition(30, EDGES, QUARTER)).toBeCloseTo(28.35);
	expect(snappedPosition(30, EDGES, 0)).toBe(30);
});

test("A position stays on the page", () => {
	expect(snappedPosition(Number.NEGATIVE_INFINITY, EDGES, QUARTER)).toBeCloseTo(-70.87);
	expect(snappedPosition(9000, EDGES, 0)).toBe(523);
});
