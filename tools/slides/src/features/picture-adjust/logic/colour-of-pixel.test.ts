// @vitest-environment node
import { expect, it } from "vitest";
import { colourOfPixel } from "./colour-of-pixel.ts";

it("gives the colour of the pixel at a place, up to the last one", () => {
	const image = { width: 2, height: 1, pixels: [255, 0, 10, 255, 1, 2, 3, 255] };
	expect(colourOfPixel(image, { x: 0.4, y: 0.5 })).toBe("#FF000A");
	expect(colourOfPixel(image, { x: 1, y: 1 })).toBe("#010203");
});
