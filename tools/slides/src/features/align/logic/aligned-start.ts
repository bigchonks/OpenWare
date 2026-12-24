/** The part of an axis that an object takes up, in points. */
interface Span {
	readonly start: number;
	readonly size: number;
}

/** Which part of an object meets the same part of what it is lined up with. */
export type AlignEdge = "start" | "middle" | "end";

const SHARE: Readonly<Record<AlignEdge, number>> = { start: 0, middle: 0.5, end: 1 };

/** Where a span starts once its `edge` lies on that of `area`. */
export function alignedStart({ size }: Span, area: Span, edge: AlignEdge): number {
	return area.start + (area.size - size) * SHARE[edge];
}
