interface Point {
	readonly x: number;
	readonly y: number;
}

/** A drag that draws a shape. */
interface Drawing {
	readonly from: Point;
	readonly to: Point;
	readonly isLine: boolean;
	/** Whether both sides follow the larger move, as with Shift held. */
	readonly keepsShape: boolean;
	/** Whether the shape grows from its centre, as with Ctrl held. */
	readonly fromCentre: boolean;
}

interface DrawnFrame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
	/** Whether a line in it runs from right to left, and from bottom to top. */
	readonly flipH: boolean;
	readonly flipV: boolean;
}

/** The slope up to which a line drawn with Shift is level: halfway to 45 degrees. */
const LEVEL_SLOPE = Math.tan(Math.PI / 8);

/** A move with both sides as long as the longer one, or for a line nearly level or upright only that one. */
function evenMove({ x, y }: Point, isLine: boolean): Point {
	const longer = Math.max(Math.abs(x), Math.abs(y));
	const shorter = Math.min(Math.abs(x), Math.abs(y));
	const isLevel = isLine && shorter < longer * LEVEL_SLOPE;
	const side = (move: number) =>
		isLevel && Math.abs(move) < longer ? 0 : longer * (move < 0 ? -1 : 1);
	return { x: side(x), y: side(y) };
}

/** The frame of the shape that a drag draws. */
export function drawnFrame({ from, to, isLine, keepsShape, fromCentre }: Drawing): DrawnFrame {
	const dragged = { x: to.x - from.x, y: to.y - from.y };
	const move = keepsShape ? evenMove(dragged, isLine) : dragged;
	const start = fromCentre ? { x: from.x - move.x, y: from.y - move.y } : from;
	const end = { x: from.x + move.x, y: from.y + move.y };
	return {
		left: Math.min(start.x, end.x),
		top: Math.min(start.y, end.y),
		width: Math.abs(end.x - start.x),
		height: Math.abs(end.y - start.y),
		flipH: isLine && end.x < start.x,
		flipV: isLine && end.y < start.y,
	};
}
