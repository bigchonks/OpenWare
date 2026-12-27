type Place = readonly [x: number, y: number];

/** How near the first point, in pixels, a click or the end of a drag closes a path. */
const REACH = 8;

/** Whether a path closes at a point, which it does by its first one once it encloses something. `scale` is the pixels of a unit. */
export function closesAt(points: readonly Place[], [x, y]: Place, scale: number): boolean {
	const [first] = points;
	if (first === undefined || points.length < 3) return false;
	return Math.hypot(first[0] - x, first[1] - y) * scale <= REACH;
}
