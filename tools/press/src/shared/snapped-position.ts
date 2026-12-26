/** The positions between the edges of the page, in points. */
interface Edges {
	readonly least: number;
	readonly most: number;
}

/** A quarter of a centimetre, which markers snap to. */
const SNAP = 72 / 2.54 / 4;

/** The nearest position that a marker snaps to, or with `isFree` the same one, inside the page. */
export function snappedPosition(position: number, { least, most }: Edges, isFree: boolean): number {
	const inside = Math.min(most, Math.max(least, position));
	const snapped = isFree ? inside : Math.round(inside / SNAP) * SNAP;
	return Math.min(most, Math.max(least, snapped));
}
