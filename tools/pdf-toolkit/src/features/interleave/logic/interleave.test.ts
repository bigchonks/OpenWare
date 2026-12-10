import { describe, expect, it } from "vitest";
import { interleave } from "./interleave.ts";

describe("interleave", () => {
	it("alternates the items and puts leftovers at the end", () => {
		expect(interleave([1, 2, 3], [9])).toEqual([1, 9, 2, 3]);
		expect(interleave([1], [8, 9])).toEqual([1, 8, 9]);
	});
});
