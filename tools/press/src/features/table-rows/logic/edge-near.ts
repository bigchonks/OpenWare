/** The place in `edges` of the one nearest to a position and no further from it than `reach`, or undefined. */
export function edgeNear(
	edges: readonly number[],
	position: number,
	reach: number,
): number | undefined {
	const away = edges.map((edge) => Math.abs(edge - position));
	const least = Math.min(...away);
	return least <= reach ? away.indexOf(least) : undefined;
}
