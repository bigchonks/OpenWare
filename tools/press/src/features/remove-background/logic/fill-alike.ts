/** A picture as rows of pixels, each with its red, green, blue and opacity from 0 to 255. */
export interface Raster {
	readonly width: number;
	readonly height: number;
	readonly data: Uint8ClampedArray;
}

/** The red, green, blue and opacity of a colour, from 0 to 255. */
export type Colour = readonly [number, number, number, number];

/** How far apart two colours are at most, in a space of their four values, that count as alike. */
const CLOSE = 48;

function isAlike(data: Uint8ClampedArray, pixel: number, colour: Colour): boolean {
	const start = pixel * 4;
	let square = 0;
	for (let channel = 0; channel < 4; channel += 1) {
		const apart = (data[start + channel] ?? 0) - (colour[channel] ?? 0);
		square += apart * apart;
	}
	return square <= CLOSE * CLOSE;
}

/** Marks with 1 in `found` the pixels like a colour that are joined to one of `seeds`, which are such pixels themselves. Those marked before stay out of it. */
export function fillAlike(
	{ width, height, data }: Raster,
	seeds: readonly number[],
	colour: Colour,
	found: Uint8Array,
): void {
	const waiting: number[] = [];
	const reach = (pixel: number) => {
		if (found[pixel] !== 0 || !isAlike(data, pixel, colour)) return;
		found[pixel] = 1;
		waiting.push(pixel);
	};
	for (const seed of seeds) reach(seed);
	const lastRow = width * (height - 1);
	let pixel = waiting.pop();
	while (pixel !== undefined) {
		const column = pixel % width;
		if (column > 0) reach(pixel - 1);
		if (column < width - 1) reach(pixel + 1);
		if (pixel >= width) reach(pixel - width);
		if (pixel < lastRow) reach(pixel + width);
		pixel = waiting.pop();
	}
}
