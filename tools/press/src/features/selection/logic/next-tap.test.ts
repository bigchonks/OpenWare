import { expect, test } from "vitest";
import { nextTap } from "./next-tap.ts";

const FIRST = nextTap(undefined, { x: 100, y: 100, time: 0 });

test("Taps close together count up, as a mouse's clicks do", () => {
	const second = nextTap(FIRST, { x: 108, y: 95, time: 250 });
	expect(second.count).toBe(2);
	expect(nextTap(second, { x: 104, y: 98, time: 500 }).count).toBe(3);
});

test("A tap later or elsewhere is the first one again", () => {
	expect(nextTap(FIRST, { x: 100, y: 100, time: 900 }).count).toBe(1);
	expect(nextTap(FIRST, { x: 100, y: 160, time: 200 }).count).toBe(1);
});
