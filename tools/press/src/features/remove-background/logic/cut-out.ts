import type { Raster } from "./fill-alike.ts";

/** The pixels of a picture with those of its background clear. */
export function cutOut({ data }: Raster, background: Uint8Array): Uint8ClampedArray<ArrayBuffer> {
	const kept = Uint8ClampedArray.from(data);
	background.forEach((isBackground, pixel) => {
		if (isBackground === 1) kept.fill(0, pixel * 4, pixel * 4 + 4);
	});
	return kept;
}
