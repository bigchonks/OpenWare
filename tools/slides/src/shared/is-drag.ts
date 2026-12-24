interface Point {
	readonly x: number;
	readonly y: number;
}

/** How far the pointer moves, in pixels, before a press is a drag and no click. */
const DRAG_DISTANCE = 4;

/** Whether the pointer went far enough from where it was pressed for a drag, both in pixels. */
export function isDrag(from: Point, to: Point): boolean {
	return Math.hypot(to.x - from.x, to.y - from.y) >= DRAG_DISTANCE;
}
