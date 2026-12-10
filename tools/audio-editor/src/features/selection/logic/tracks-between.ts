/** The ids from `from` to `to` in the order of `ids`, both included; only `to` when `from` is not there. */
export function tracksBetween(ids: readonly number[], from: number, to: number): number[] {
	const first = ids.indexOf(from);
	const last = ids.indexOf(to);
	if (first < 0 || last < 0) return ids.filter((id) => id === to);
	return ids.slice(Math.min(first, last), Math.max(first, last) + 1);
}
