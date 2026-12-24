import type { LineArrow } from "./line.ts";

/** How many times as large as the line is wide an arrow is. */
const SIZES: Readonly<Record<string, number>> = { sm: 2, med: 3, lg: 5 };
const USUAL_SIZE = 3;

/** The width, in points, that the arrows of thinner lines are sized for, as they could not be seen otherwise. */
const LEAST_WIDTH = 2;

/** How far short of its end a line stops under each arrow, as a share of the arrow's length, so that it does not show beside the tip. */
const COVERED: Readonly<Record<string, number>> = { triangle: 0.6, stealth: 0.6, arrow: 0.15 };

/** The length or width in points of an arrow of a size, such as med, on a line `lineWidth` points wide. */
export function arrowSide(size: string, lineWidth: number): number {
	return (SIZES[size] ?? USUAL_SIZE) * Math.max(lineWidth, LEAST_WIDTH);
}

/** How many points short of its end a line stops under an arrow. */
export function arrowCover({ type, length }: LineArrow, lineWidth: number): number {
	return (COVERED[type] ?? 0) * arrowSide(length, lineWidth);
}
