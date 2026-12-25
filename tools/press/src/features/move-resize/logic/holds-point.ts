import { type Point, type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";

/** Whether a point is in a frame or on its edge, `reach` points around it counting too. */
export function holdsPoint(
	{ left, top, width, height, rotation }: TurnedFrame,
	{ x, y }: Point,
	reach = 0,
): boolean {
	const away = { x: x - left - width / 2, y: y - top - height / 2 };
	const inside = turnedPoint(away, -rotation);
	return Math.abs(inside.x) <= width / 2 + reach && Math.abs(inside.y) <= height / 2 + reach;
}
