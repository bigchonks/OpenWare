import { describe, expect, it } from "vitest";
import { largerSize, smallerSize } from "./font-sizes.ts";

describe("largerSize", () => {
	it("goes through the list, then in tens up to the largest", () => {
		expect([7, 12, 13, 72, 80, 85, 1630, 1638].map(largerSize)).toEqual([
			8, 14, 14, 80, 90, 90, 1638, 1638,
		]);
	});
});

describe("smallerSize", () => {
	it("goes down in tens, then through the list, then by a point", () => {
		expect([1638, 90, 85, 80, 75, 72, 13, 8, 1.5, 1].map(smallerSize)).toEqual([
			1630, 80, 80, 72, 72, 48, 12, 7, 1, 1,
		]);
	});
});
