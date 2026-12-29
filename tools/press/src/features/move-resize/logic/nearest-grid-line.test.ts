import { expect, test } from "vitest";
import { nearestGridLine } from "./nearest-grid-line.ts";

test("A place goes to the nearest line, on either side of the origin", () => {
	const grid = { origin: 10, spacing: 36 };
	expect(nearestGridLine(27, grid)).toBe(10);
	expect(nearestGridLine(29, grid)).toBe(46);
	expect(nearestGridLine(-20, grid)).toBe(-26);
});
