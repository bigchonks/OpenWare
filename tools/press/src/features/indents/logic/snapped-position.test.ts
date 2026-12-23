import { expect, test } from "vitest";
import { snappedPosition } from "./snapped-position.ts";

const EDGES = { least: -72, most: 523 };

test("A position snaps to quarters of a centimetre", () => {
	expect(snappedPosition(30, EDGES, false)).toBeCloseTo(28.35);
	expect(snappedPosition(30, EDGES, true)).toBe(30);
});

test("A position stays on the page", () => {
	expect(snappedPosition(Number.NEGATIVE_INFINITY, EDGES, false)).toBeCloseTo(-70.87);
	expect(snappedPosition(9000, EDGES, true)).toBe(523);
});
