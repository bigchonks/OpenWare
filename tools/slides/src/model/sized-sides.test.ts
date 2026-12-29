// @vitest-environment node
import { describe, expect, it } from "vitest";
import { sizedSides } from "./sized-sides.ts";

const before = { width: 200, height: 100 };

describe("sizedSides", () => {
	it("sets each side alone, by a length or by a percentage", () => {
		expect(sizedSides(before, { width: 50 }, false)).toEqual({ width: 50, height: 100 });
		expect(sizedSides(before, { scaleHeight: 150 }, false)).toEqual({ width: 200, height: 150 });
	});

	it("has the other side follow in a locked aspect ratio", () => {
		expect(sizedSides(before, { width: 50 }, true)).toEqual({ width: 50, height: 25 });
		expect(sizedSides(before, { scaleHeight: 150 }, true)).toEqual({ width: 300, height: 150 });
	});

	it("takes both sides as given, locked or not", () => {
		const given = { width: 10, height: 90 };
		expect(sizedSides(before, given, true)).toEqual(given);
	});

	it("leaves a side beside one of no length", () => {
		const line = { width: 0, height: 100 };
		expect(sizedSides(line, { width: 40 }, true)).toEqual({ width: 40, height: 100 });
	});
});
