import type { Colour, Raster } from "./fill-alike.ts";

/** The colour of a pixel, by its place in the rows of a picture one after another. */
export function colourOfPixel({ data }: Raster, pixel: number): Colour {
	const [red = 0, green = 0, blue = 0, opacity = 0] = data.subarray(pixel * 4, pixel * 4 + 4);
	return [red, green, blue, opacity];
}
