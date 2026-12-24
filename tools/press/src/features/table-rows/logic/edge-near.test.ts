import { expect, test } from "vitest";
import { edgeNear } from "./edge-near.ts";

test("The nearest edge is found only within reach", () => {
	expect(edgeNear([0, 20, 40], 23, 5)).toBe(1);
	expect(edgeNear([0, 6, 40], 4, 5)).toBe(1);
	expect(edgeNear([0, 20, 40], 30, 5)).toBeUndefined();
	expect(edgeNear([], 0, 5)).toBeUndefined();
});
