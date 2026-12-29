import { colourOfPixel } from "./colour-of-pixel.ts";
import { type Colour, fillAlike, type Raster } from "./fill-alike.ts";

/** How many neighbouring values of a channel are counted as one. */
const STEP = 16;

/** The pixels along the four edges of a picture. */
function edgePixels({ width, height }: Raster): number[] {
	const columns = Array.from({ length: width }, (_, column) => column);
	const rows = Array.from({ length: height }, (_, row) => row * width);
	const lastRow = (height - 1) * width;
	return [
		...columns,
		...columns.map((column) => lastRow + column),
		...rows,
		...rows.map((start) => start + width - 1),
	];
}

function meanOf(colours: readonly Colour[]): Colour {
	const mean = (channel: 0 | 1 | 2 | 3) =>
		colours.reduce((sum, colour) => sum + colour[channel], 0) / colours.length;
	return [mean(0), mean(1), mean(2), mean(3)];
}

/** The mean of the commonest colours, those close to each other counted as one. */
function commonestColour(colours: readonly Colour[]): Colour {
	const groups = Map.groupBy(colours, (colour) =>
		colour.map((value) => Math.floor(value / STEP)).join(" "),
	);
	const [first = [], ...others] = groups.values();
	return meanOf(others.reduce((most, group) => (group.length > most.length ? group : most), first));
}

/** The background of a picture, 1 for each of its pixels: those joined to its edge whose colour is close to the commonest one there. */
export function edgeBackground(raster: Raster): Uint8Array {
	const edge = edgePixels(raster);
	const colour = commonestColour(edge.map((pixel) => colourOfPixel(raster, pixel)));
	const background = new Uint8Array(raster.width * raster.height);
	fillAlike(raster, edge, colour, background);
	return background;
}
