import { describe, expect, it } from "vitest";
import { numberLabel } from "./number-label.ts";

describe("numberLabel", () => {
	it("names the page's position and the page count", () => {
		expect(numberLabel(2, 3)).toBe("Page 2 of 3");
	});
});
