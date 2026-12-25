/** How near an edge or the middle of a dragged object comes to a guide before it snaps to that, in points. */
const REACH = 4;

/** A guide that an object snaps to, and how far that takes it. */
interface Snap {
	readonly guide: number;
	readonly by: number;
}

/** The guide nearest to either end or the middle of a stretch of one axis, or undefined where none is near. */
export function nearestGuide(
	start: number,
	length: number,
	guides: readonly number[],
): Snap | undefined {
	const snaps = [start, start + length / 2, start + length].flatMap((place) =>
		guides.map((guide) => ({ guide, by: guide - place })),
	);
	return snaps
		.filter(({ by }) => Math.abs(by) <= REACH)
		.sort((one, other) => Math.abs(one.by) - Math.abs(other.by))[0];
}
