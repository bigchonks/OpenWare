import { type Point, turnedPoint } from "../shared/turned-point.ts";

/** How something is turned on its page about a point of it. */
export interface Turn {
	/** In degrees clockwise. */
	readonly degrees: number;
	readonly x: number;
	readonly y: number;
}

/** Where a point of the page is among things that are turned, as if they were not. */
export function pointWithin<At extends Point>(point: At, turn: Turn | undefined): At {
	if (turn === undefined) return point;
	const away = turnedPoint({ x: point.x - turn.x, y: point.y - turn.y }, -turn.degrees);
	return { ...point, x: turn.x + away.x, y: turn.y + away.y };
}
