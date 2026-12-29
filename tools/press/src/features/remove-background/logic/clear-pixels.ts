import type { Raster } from "./fill-alike.ts";

/** Which pixels of a picture are clear, 1 for each of those. */
export function clearPixels({ width, height, data }: Raster): Uint8Array {
	return Uint8Array.from({ length: width * height }, (_, pixel) =>
		data[pixel * 4 + 3] === 0 ? 1 : 0,
	);
}
