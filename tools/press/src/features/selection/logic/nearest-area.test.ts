import { describe, expect, it } from "vitest";
import { nearestArea } from "./nearest-area.ts";

const pages = [
	{ left: 100, right: 700, top: 0, bottom: 900 },
	{ left: 100, right: 700, top: 916, bottom: 1816 },
];

describe("nearestArea", () => {
	it("finds the page a point is on, or beside", () => {
		expect(nearestArea(pages, 300, 1000)).toBe(1);
		expect(nearestArea(pages, 10, 1000)).toBe(1);
	});

	it("finds the closer page for a point between two", () => {
		expect(nearestArea(pages, 300, 903)).toBe(0);
		expect(nearestArea(pages, 300, 914)).toBe(1);
	});
});
