import { describe, expect, it } from "vitest";
import { tileRatio } from "./tile-ratio.ts";

describe("tileRatio", () => {
	it("keeps the page's shape, and swaps the sides of a page turned a quarter", () => {
		expect(tileRatio({ width: 612, height: 792, rotation: 0 })).toEqual({
			ratio: "612 / 792",
			wide: false,
		});
		expect(tileRatio({ width: 612, height: 792, rotation: 270 })).toEqual({
			ratio: "792 / 612",
			wide: true,
		});
	});
});
