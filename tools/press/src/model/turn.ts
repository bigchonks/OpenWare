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

/** Where on the page a point is that is measured among things that are turned, as if they were not. */
export function pointOnPage<At extends Point>(point: At, turn: Turn | undefined): At {
	return turn === undefined ? point : pointWithin(point, { ...turn, degrees: -turn.degrees });
}

/** An upright part of a page, in points from its top-left corner. */
interface Bounds {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** What something turned covers of its page from side to side and from top to bottom. */
export function boundsOnPage(area: Bounds, turn: Turn | undefined): Bounds {
	if (turn === undefined) return area;
	const [right, bottom] = [area.left + area.width, area.top + area.height];
	const corners = [
		{ x: area.left, y: area.top },
		{ x: right, y: area.top },
		{ x: area.left, y: bottom },
		{ x: right, y: bottom },
	].map((corner) => pointOnPage(corner, turn));
	const across = corners.map(({ x }) => x);
	const down = corners.map(({ y }) => y);
	const [left, top] = [Math.min(...across), Math.min(...down)];
	return { left, top, width: Math.max(...across) - left, height: Math.max(...down) - top };
}
