import type { Side } from "./handle-sides.ts";

interface Span {
	readonly start: number;
	readonly size: number;
}

/** Where on its axis a span's `side` lies once it is dragged so that the span is `resized` long, the other way round from `sizeToward`. */
export function sidePlace(
	{ start, size }: Span,
	side: Side,
	resized: number,
	fromCentre: boolean,
): number {
	const middle = start + size / 2;
	if (side === 0) return middle;
	return fromCentre ? middle + (side * resized) / 2 : middle + side * (resized - size / 2);
}
