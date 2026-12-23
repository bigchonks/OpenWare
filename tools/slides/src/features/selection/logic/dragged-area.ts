interface Point {
	readonly x: number;
	readonly y: number;
}

interface Drag {
	/** Where the pointer was pressed, in pixels. */
	readonly from: Point;
	readonly to: Point;
}

/** How far the pointer moves before a click is a drag, in pixels. */
const DRAG_DISTANCE = 4;

/** The rectangle dragged on a slide whose corner is at `corner`, in points, or null for a click. `scale` is in pixels per point. */
export function draggedArea(
	{ from, to }: Drag,
	corner: Point,
	scale: number,
): { left: number; top: number; width: number; height: number } | null {
	const [across, down] = [Math.abs(to.x - from.x), Math.abs(to.y - from.y)];
	if (scale <= 0 || Math.max(across, down) < DRAG_DISTANCE) return null;
	return {
		left: (Math.min(from.x, to.x) - corner.x) / scale,
		top: (Math.min(from.y, to.y) - corner.y) / scale,
		width: across / scale,
		height: down / scale,
	};
}
