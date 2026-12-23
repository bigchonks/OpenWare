interface Point {
	readonly x: number;
	readonly y: number;
}

/** The step in degrees that a turn keeps to with Shift held. */
const STEP = 15;

/** The angle clockwise from straight up of `point` seen from `centre`, in degrees, or null when they are one point. */
function angleOf(point: Point, centre: Point): number | null {
	const [across, up] = [point.x - centre.x, centre.y - point.y];
	return across === 0 && up === 0 ? null : (Math.atan2(across, up) * 180) / Math.PI;
}

/** How many degrees clockwise turn something at `rotation` about `centre` so that its top points at `point`. With `snaps`, it ends at a multiple of 15 degrees. */
export function turnToward(
	{ centre, rotation }: { centre: Point; rotation: number },
	point: Point,
	snaps: boolean,
): number {
	const angle = angleOf(point, centre);
	if (angle === null) return 0;
	return (snaps ? Math.round(angle / STEP) * STEP : angle) - rotation;
}
