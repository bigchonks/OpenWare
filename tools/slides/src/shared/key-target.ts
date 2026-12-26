/** The place from 0 that a key moves to from `place` among `count` items of a list, or undefined for a key that moves nowhere. */
export function keyTarget(key: string, place: number, count: number): number | undefined {
	const targets: Readonly<Record<string, number>> = {
		ArrowUp: Math.max(0, place - 1),
		ArrowDown: Math.min(count - 1, place + 1),
		Home: 0,
		End: count - 1,
	};
	return targets[key];
}
