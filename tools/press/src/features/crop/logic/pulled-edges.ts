import type { Point } from "../../../shared/turned-point.ts";
import type { Edges } from "./cropped-frame.ts";

/** A crop handle that is dragged. */
interface Pull {
	/** The side the handle is on: -1 for left or top, 1 for right or bottom, and 0 for neither. */
	readonly side: Point;
	/** How far it goes, along the sides of the frame. */
	readonly by: Point;
	readonly keepsRatio: boolean;
}

/** How far the ends of an axis go inwards once it gains a length at the side that is dragged, or at both. */
function endsOf(side: number, gained: number): readonly [start: number, end: number] {
	if (side === 0) return [-gained / 2, -gained / 2];
	return side < 0 ? [-gained, 0] : [0, -gained];
}

/** What both axes gain, as a share of what they are, where the frame keeps its proportions: that of the one that is pulled farther. */
function sharedGain(across: number, down: number): number {
	return Math.abs(across) >= Math.abs(down) ? across : down;
}

/** How far the edges of a frame go inwards as one of its crop handles is dragged. */
export function pulledEdges(
	{ width, height }: { readonly width: number; readonly height: number },
	{ side, by, keepsRatio }: Pull,
): Edges {
	const own = { x: side.x * by.x, y: side.y * by.y };
	const share = sharedGain(own.x / width, own.y / height);
	const gained = keepsRatio ? { x: width * share, y: height * share } : own;
	const [left, right] = endsOf(side.x, gained.x);
	const [top, bottom] = endsOf(side.y, gained.y);
	return { left, top, right, bottom };
}
