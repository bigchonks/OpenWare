import { colourOfPixel } from "./colour-of-pixel.ts";
import { fillAlike, type Raster } from "./fill-alike.ts";

/** A place in a picture, as shares of its width and height. */
interface Place {
	readonly across: number;
	readonly down: number;
}

/** A line drawn over what is to be kept or removed. */
interface Mark {
	readonly mark: "keep" | "remove";
	readonly from: Place;
	readonly to: Place;
}

/** The pixels under a line, one for each step along its longer axis. */
function pixelsUnder({ width, height }: Raster, { from, to }: Mark): number[] {
	const [across, down] = [(to.across - from.across) * width, (to.down - from.down) * height];
	const steps = Math.ceil(Math.max(Math.abs(across), Math.abs(down), 1));
	return Array.from({ length: steps + 1 }, (_, step) => {
		const column = Math.floor(from.across * width + (across * step) / steps);
		const row = Math.floor(from.down * height + (down * step) / steps);
		return Math.min(row, height - 1) * width + Math.min(column, width - 1);
	});
}

/** The background of a picture once a mark is drawn on it: the whole joined areas of like colour under that are kept or removed. */
export function withMark(raster: Raster, background: Uint8Array, mark: Mark): Uint8Array {
	const marked = new Uint8Array(background.length);
	for (const pixel of pixelsUnder(raster, mark)) {
		if (marked[pixel] === 0) fillAlike(raster, [pixel], colourOfPixel(raster, pixel), marked);
	}
	const value = mark.mark === "remove" ? 1 : 0;
	return background.map((before, pixel) => (marked[pixel] === 1 ? value : before));
}
