import { describe, expect, it } from "vitest";
import { timeAt } from "./time-at.ts";

describe("timeAt", () => {
	it("maps a position across the area onto the times it shows", () => {
		expect(timeAt(150, { left: 100, width: 200 }, { start: 1, end: 3 })).toBe(1.5);
	});
});
