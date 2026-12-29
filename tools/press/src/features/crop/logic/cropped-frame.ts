import { type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";

/** How far each edge of a frame goes inwards, in points, below 0 for one that goes outwards. */
export interface Edges {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** A frame once its edges have moved, what it keeps of the page staying where it is. */
export function croppedFrame(
	{ left, top, width, height, rotation }: TurnedFrame,
	edges: Edges,
): TurnedFrame {
	const size = {
		width: width - edges.left - edges.right,
		height: height - edges.top - edges.bottom,
	};
	const middle = turnedPoint(
		{ x: (edges.left - edges.right) / 2, y: (edges.top - edges.bottom) / 2 },
		rotation,
	);
	return {
		left: left + middle.x + (width - size.width) / 2,
		top: top + middle.y + (height - size.height) / 2,
		...size,
		rotation,
	};
}
