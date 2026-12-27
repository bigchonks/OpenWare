type Place = readonly [x: number, y: number];

/** How far the pointer goes, in pixels, before a scribble gets another point. */
const STEP = 2;

/** The points of a scribble once the pointer is at another place. One that has not begun stays empty. `scale` is the pixels of a unit. */
export function scribbledPoints(
	points: readonly Place[],
	at: Place,
	scale: number,
): readonly Place[] {
	const last = points.at(-1);
	if (last === undefined) return points;
	const distance = Math.hypot(last[0] - at[0], last[1] - at[1]) * scale;
	return distance < STEP ? points : [...points, at];
}
