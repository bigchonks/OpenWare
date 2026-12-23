interface Area {
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
}

/** The place in a list of the area nearest to a point: the one it is in, or else the closest up or down. */
export function nearestArea(areas: readonly Area[], x: number, y: number): number {
	const distances = areas.map(({ left, top, right, bottom }) => {
		const down = Math.max(0, top - y, y - bottom);
		const across = Math.max(0, left - x, x - right);
		return down * 10_000 + across;
	});
	return distances.indexOf(Math.min(...distances));
}
