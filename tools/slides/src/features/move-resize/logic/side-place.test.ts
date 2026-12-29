// @vitest-environment node
import { expect, it } from "vitest";
import type { Side } from "./handle-sides.ts";
import { sidePlace } from "./side-place.ts";
import { sizeToward } from "./size-toward.ts";

const span = { start: 100, size: 40 };

it("puts a side where dragging it gives that size", () => {
	expect(sidePlace(span, 1, 60, false)).toBe(160);
	expect(sidePlace(span, -1, 60, false)).toBe(80);
	expect(sidePlace(span, 1, -10, false)).toBe(90);
	expect(sidePlace(span, -1, 60, true)).toBe(90);
	for (const side of [-1, 1] satisfies Side[]) {
		for (const fromCentre of [false, true]) {
			const place = sidePlace(span, side, 70, fromCentre);
			expect(sizeToward(span, side, place, fromCentre)).toBe(70);
		}
	}
});

it("leaves the size alone on an axis the handle does not move", () => {
	expect(sizeToward(span, 0, 500, false)).toBe(40);
	expect(sidePlace(span, 0, 40, false)).toBe(120);
});
