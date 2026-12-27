import { closesAt } from "./closes-at.ts";

type Place = readonly [x: number, y: number];

/** A path that is being drawn: its points so far, and how it ends once it is done. */
export interface PathStep {
	readonly points: readonly Place[];
	readonly ends?: "open" | "closed";
}

/** A click while a path is drawn. */
interface PathClick {
	readonly at: Place;
	/** Whether it is the second one of a double-click. */
	readonly isRepeat: boolean;
	/** The pixels of a unit. */
	readonly scale: number;
}

/** A path after a click, which adds a point, closes it on its first point, or as a double-click ends it open. */
export function clickedPath(
	points: readonly Place[],
	{ at, isRepeat, scale }: PathClick,
): PathStep {
	// The first click of a double-click has placed its point.
	if (isRepeat) return { points, ends: "open" };
	if (closesAt(points, at, scale)) return { points, ends: "closed" };
	return { points: [...points, at] };
}
