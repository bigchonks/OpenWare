/** Moves page `id` by `step` places, staying within the list. */
export function shiftPage<T extends { id: string }>(
	list: readonly T[],
	id: string,
	step: number,
): T[] {
	const from = list.findIndex((page) => page.id === id);
	const to = Math.min(Math.max(from + step, 0), list.length - 1);
	if (from === -1 || from === to) return [...list];
	const next = [...list];
	const [page] = next.splice(from, 1);
	if (page !== undefined) next.splice(to, 0, page);
	return next;
}
