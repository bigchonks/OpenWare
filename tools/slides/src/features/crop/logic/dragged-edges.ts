/** Which edge of a frame a crop handle moves along an axis: where it starts, where it ends, or neither. */
type Side = -1 | 0 | 1;

/** The edges that a crop handle moves. */
export interface HandleSides {
	readonly across: Side;
	readonly down: Side;
}

/** How far each edge of a crop frame moves inwards, in points; below 0 outwards. */
export interface Edges {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

interface HandleDrag {
	readonly frame: { readonly width: number; readonly height: number };
	readonly sides: HandleSides;
	/** How far the handle is dragged, along the frame's own axes. */
	readonly move: { readonly x: number; readonly y: number };
	/** Whether the frame keeps its proportions, as with Shift held. */
	readonly keepsShape: boolean;
}

/** The shortest side that a drag leaves the frame, in points. */
const SHORTEST = 1;

/** How much shorter a side of `length` gets when the edge that `side` names moves. */
function shortened(length: number, side: Side, move: number): number {
	return side === 0 ? 0 : Math.min(-side * move, length - SHORTEST);
}

/** Shares what a side loses between its two edges: all of it to the one that is dragged, or half to each. */
function shared(loss: number, side: Side): readonly [start: number, end: number] {
	if (side === 0) return [loss / 2, loss / 2];
	return side < 0 ? [loss, 0] : [0, loss];
}

/** The share that both sides of a frame lose to keep its proportions: the smaller one of the sides that are dragged. */
function commonShare({ frame, sides }: HandleDrag, across: number, down: number): number {
	const shares = [
		...(sides.across === 0 ? [] : [across / frame.width]),
		...(sides.down === 0 ? [] : [down / frame.height]),
	];
	return Math.min(...shares);
}

/** How far the edges of a crop frame move when one of its handles is dragged. */
export function draggedEdges(drag: HandleDrag): Edges {
	const { frame, sides, move, keepsShape } = drag;
	const across = shortened(frame.width, sides.across, move.x);
	const down = shortened(frame.height, sides.down, move.y);
	const share = keepsShape ? commonShare(drag, across, down) : 0;
	const [left, right] = shared(keepsShape ? share * frame.width : across, sides.across);
	const [top, bottom] = shared(keepsShape ? share * frame.height : down, sides.down);
	return { left, top, right, bottom };
}
