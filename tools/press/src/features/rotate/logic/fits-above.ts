import { type TurnedFrame, turnedPoint } from "../../../shared/turned-point.ts";

interface PageSize {
	readonly width: number;
	readonly height: number;
}

/** Whether what stands `distance` points above the top edge of a frame, turned with it, is on the page. */
export function fitsAbove(
	{ left, top, width, height, rotation }: TurnedFrame,
	page: PageSize,
	distance: number,
): boolean {
	const above = turnedPoint({ x: 0, y: -height / 2 - distance }, rotation);
	const x = left + width / 2 + above.x;
	const y = top + height / 2 + above.y;
	return x >= 0 && x <= page.width && y >= 0 && y <= page.height;
}
