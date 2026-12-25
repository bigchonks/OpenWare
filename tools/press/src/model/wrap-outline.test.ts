import { expect, test } from "vitest";
import { FRAME_OUTLINE, wrapOutline } from "./wrap-outline.ts";

const drawing = {
	kind: "shape",
	geometry: "ellipse",
	adjustments: {},
	width: 80,
	height: 40,
} as const;

test("The outline of a shape is a share of its frame, whatever its size", () => {
	const outline = wrapOutline(drawing);
	expect(outline.length).toBeGreaterThan(12);
	for (const { x, y } of outline) {
		expect(Math.hypot(x - 0.5, y - 0.5)).toBeCloseTo(0.5, 2);
	}
});

test("A picture, and a shape without a size, has the outline of its frame", () => {
	expect(wrapOutline({ ...drawing, kind: "picture" })).toBe(FRAME_OUTLINE);
	expect(wrapOutline({ ...drawing, width: 0 })).toBe(FRAME_OUTLINE);
});
