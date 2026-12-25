import { expect, test } from "vitest";
import type { DrawnFill, DrawnLine } from "./fill.ts";
import { shapeParts } from "./shape-parts.ts";

const RED = { hex: "#800000", theme: null, transparency: 0 };
const NO_ARROW = { type: "none", width: "med", length: "med" };
const fill: DrawnFill = { kind: "solid", colour: RED, gradient: null, image: null };
const line: DrawnLine = {
	...{ kind: "solid", colour: RED, gradient: null, width: 1, dash: "solid" },
	...{ startArrow: NO_ARROW, endArrow: { ...NO_ARROW, type: "triangle" } },
};
const parts = (geometry: string, height = 100, adjustments = {}) =>
	shapeParts({ geometry, adjustments, width: 100, height, fill, line });

test("A line stops short under its arrow, whose tip is where it ends", () => {
	const [part] = parts("line", 75);
	expect(part?.path).toBe("M0 0L97.12 72.84");
	expect(part?.heads).toEqual([{ path: "M100 75L93.4 73.8L97 69Z", isFilled: true }]);
	expect(part?.fill.colour).toBeNull();
});

test("A closed shape has no arrows, and its sides are lighter or darker than its fill", () => {
	const cube = parts("cube");
	expect(cube.flatMap(({ heads }) => heads)).toEqual([]);
	const colours = cube.flatMap((part) => part.fill.colour?.hex ?? []);
	expect(colours).toContain("#800000");
	expect(new Set(colours).size).toBeGreaterThan(1);
});

test("Adjustments change a shape", () => {
	expect(parts("roundRect", 100, { adj: 50_000 })).not.toEqual(parts("roundRect"));
});
