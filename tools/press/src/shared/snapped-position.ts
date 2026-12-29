/** The positions between the edges of the page, in points. */
interface Edges {
	readonly least: number;
	readonly most: number;
}

/** The nearest position inside the page that is a number of `steps` points from the start, or with 0 the same one. */
export function snappedPosition(position: number, { least, most }: Edges, step: number): number {
	const inside = Math.min(most, Math.max(least, position));
	const snapped = step === 0 ? inside : Math.round(inside / step) * step;
	return Math.min(most, Math.max(least, snapped));
}
