import type { Side } from "./handle-sides.ts";

interface Span {
	readonly start: number;
	readonly size: number;
}

/** How long a span is with its `side` dragged to a place on its axis: below 0 where that passes the other side, or the middle with `fromCentre`, which keeps the middle in place instead. */
export function sizeToward(
	{ start, size }: Span,
	side: Side,
	to: number,
	fromCentre: boolean,
): number {
	if (side === 0) return size;
	const fixed = side === 1 ? start : start + size;
	return fromCentre ? 2 * side * (to - start - size / 2) : side * (to - fixed);
}
