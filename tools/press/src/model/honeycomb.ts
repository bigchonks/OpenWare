import { hexOf, rgbFromHsl } from "./colour-maths.ts";

/** How many rings of colours lie around the white one in the middle. */
const RINGS = 6;
/** The lightness of each ring, from the middle outwards. */
const LIGHTNESS = [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.3];
/** How many greys there are, black among them; white is the middle of the honeycomb. */
const GREY_COUNT = 14;

/** The colour of a cell: its direction from the middle is the hue, and its ring the lightness. */
function cellColour(column: number, row: number): string {
	const ring = Math.max(Math.abs(column), Math.abs(row), Math.abs(column + row));
	const angle = Math.atan2((row * Math.sqrt(3)) / 2, column + row / 2);
	const hue = ((angle * 180) / Math.PI + 360) % 360;
	return hexOf(rgbFromHsl([hue, 1, LIGHTNESS[ring] ?? 0]));
}

/** A row of the honeycomb, as many cells shorter as it is far from the middle. */
function rowColours(row: number): string[] {
	const first = Math.max(-RINGS, -RINGS - row);
	const count = 2 * RINGS + 1 - Math.abs(row);
	return Array.from({ length: count }, (_, at) => cellColour(first + at, row));
}

/** The rows of colours that the Colours dialog shows as a honeycomb. */
export const HONEYCOMB: readonly (readonly string[])[] = Array.from(
	{ length: 2 * RINGS + 1 },
	(_, at) => rowColours(at - RINGS),
);

/** The row of greys under the honeycomb, down to black. */
export const GREYS: readonly string[] = Array.from({ length: GREY_COUNT }, (_, at) => {
	const share = 1 - (at + 1) / GREY_COUNT;
	return hexOf([share, share, share]);
});
