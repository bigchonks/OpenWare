import { describe, expect, it } from "vitest";
import { pictureSize } from "./picture-size.ts";

describe("pictureSize", () => {
	it("fits a portrait page's height to the size", () => {
		expect(pictureSize(600, 800, 0, 200)).toEqual({ width: 150, height: 200 });
	});

	it("swaps the sides of a turned page", () => {
		expect(pictureSize(600, 800, 90, 200)).toEqual({ width: 200, height: 150 });
	});
});
