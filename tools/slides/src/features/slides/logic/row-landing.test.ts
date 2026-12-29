// @vitest-environment node
import { expect, it } from "vitest";
import { rowLanding } from "./row-landing.ts";

const box = (left: number, top: number) => ({ left, top, right: left + 100, bottom: top + 60 });
/** Two rows: three pictures, then one. */
const BOXES = [box(0, 0), box(110, 0), box(220, 0), box(0, 80)];

it("lands before the picture whose middle the pointer has not passed, in its row", () => {
	expect(rowLanding(BOXES, { x: 120, y: 30 })).toEqual({ beside: 1, isAfter: false });
	expect(rowLanding(BOXES, { x: 170, y: 30 })).toEqual({ beside: 2, isAfter: false });
	expect(rowLanding(BOXES, { x: 10, y: 90 })).toEqual({ beside: 3, isAfter: false });
});

it("lands after the last picture of a row beside it, and in the nearest row outside of them all", () => {
	expect(rowLanding(BOXES, { x: 400, y: 30 })).toEqual({ beside: 2, isAfter: true });
	expect(rowLanding(BOXES, { x: 400, y: 500 })).toEqual({ beside: 3, isAfter: true });
	expect(rowLanding(BOXES, { x: 10, y: -20 })).toEqual({ beside: 0, isAfter: false });
	expect(rowLanding([], { x: 0, y: 0 })).toBeNull();
});
