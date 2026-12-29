import { expect, test } from "vitest";
import { isSecondTap } from "./is-second-tap.ts";

const first = { clientX: 100, clientY: 50, timeStamp: 1000 };

test("two taps soon after each other in one place are a double tap", () => {
	expect(isSecondTap(first, { clientX: 108, clientY: 55, timeStamp: 1250 })).toBe(true);
});

test("a tap that is the first, too late or elsewhere is not the second", () => {
	expect(isSecondTap(undefined, first)).toBe(false);
	expect(isSecondTap(first, { ...first, timeStamp: 1600 })).toBe(false);
	expect(isSecondTap(first, { ...first, clientX: 160, timeStamp: 1200 })).toBe(false);
});
