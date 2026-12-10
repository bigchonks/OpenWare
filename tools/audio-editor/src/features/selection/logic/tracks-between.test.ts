import { describe, expect, it } from "vitest";
import { tracksBetween } from "./tracks-between.ts";

describe("tracksBetween", () => {
	it("gives the tracks between two, in either direction", () => {
		expect(tracksBetween([4, 7, 9, 2], 9, 7)).toEqual([7, 9]);
		expect(tracksBetween([4, 7, 9, 2], 4, 2)).toEqual([4, 7, 9, 2]);
	});

	it("gives the last one alone when the first is gone", () => {
		expect(tracksBetween([4, 7], 5, 7)).toEqual([7]);
	});
});
