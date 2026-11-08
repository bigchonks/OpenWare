import { describe, expect, it } from "vitest";
import { reversed } from "./reversed.ts";

describe("reversed", () => {
	it("returns the items last first and keeps the original order", () => {
		const items = [1, 2, 3];
		expect(reversed(items)).toEqual([3, 2, 1]);
		expect(items).toEqual([1, 2, 3]);
	});
});
