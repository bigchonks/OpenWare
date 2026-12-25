import { type Point, type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";

/** A sizing handle that is dragged to a point of the page. */
interface Pull {
	/** The side the handle is on: -1 for left or top, 1 for right or bottom, and 0 for neither. */
	readonly side: Point;
	readonly to: Point;
	/** Whether a corner changes both sides in proportion. */
	readonly keepsRatio: boolean;
	readonly fromCentre: boolean;
}

/** What becomes of a side: its length, and that as a share of what it was. Both are below 0 for a side that is dragged past the other end. */
export interface PulledSide {
	readonly length: number;
	readonly ratio: number;
}

/** The length of a side with its handle `reach` from the middle, towards the side it is on. */
function pulledLength(own: number, side: number, reach: number, fromCentre: boolean): number {
	if (side === 0) return own;
	return fromCentre ? 2 * reach * side : reach * side + own / 2;
}

/** The share of a side that a length is; one that had no length has none to keep in proportion. */
function ratioOf(length: number, own: number): number {
	return own === 0 ? 1 : length / own;
}

/** What becomes of the width and the height of a frame as one of its handles is dragged. */
export function handlePull(
	{ left, top, width, height, rotation }: TurnedFrame,
	{ side, to, keepsRatio, fromCentre }: Pull,
): { across: PulledSide; down: PulledSide } {
	const away = { x: to.x - left - width / 2, y: to.y - top - height / 2 };
	const reach = turnedPoint(away, -rotation);
	const pulled = {
		x: pulledLength(width, side.x, reach.x, fromCentre),
		y: pulledLength(height, side.y, reach.y, fromCentre),
	};
	const ratio = { x: ratioOf(pulled.x, width), y: ratioOf(pulled.y, height) };
	const isCorner = side.x !== 0 && side.y !== 0;
	if (!keepsRatio || !isCorner) {
		return {
			across: { length: pulled.x, ratio: ratio.x },
			down: { length: pulled.y, ratio: ratio.y },
		};
	}
	const isWider = Math.abs(ratio.x - 1) >= Math.abs(ratio.y - 1);
	const larger = Math.abs(isWider ? ratio.x : ratio.y);
	const inProportion = (own: number, before: number): PulledSide => {
		const share = before < 0 ? -larger : larger;
		return { length: own * share, ratio: share };
	};
	return { across: inProportion(width, ratio.x), down: inProportion(height, ratio.y) };
}
