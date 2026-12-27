/** The part of an axis that something takes up, in points. */
interface Span {
	readonly start: number;
	readonly size: number;
}

/** How near a smart guide pulls, in points. */
const REACH = 4;

/** The places on an axis that line up with others: where a span starts, its middle and where it ends. */
function linesOf({ start, size }: Span): number[] {
	return [start, start + size / 2, start + size];
}

/**
 * How far a span dragged by `move` along an axis goes, once its nearest edge or middle that is near one
 * of `others`, within `reach` points, lies on it, and the place of the smart guide there. Without any near, it goes as far as dragged.
 */
export function snappedMove(
	move: number,
	dragged: Span,
	others: readonly Span[],
	reach = REACH,
): { move: number; guide: number | null } {
	const targets = others.flatMap(linesOf);
	const pulls = linesOf(dragged).flatMap((line) =>
		targets.map((guide) => ({ guide, pull: guide - (line + move) })),
	);
	const [nearest] = pulls.sort((one, other) => Math.abs(one.pull) - Math.abs(other.pull));
	if (nearest === undefined || Math.abs(nearest.pull) > reach) return { move, guide: null };
	return { move: move + nearest.pull, guide: nearest.guide };
}
