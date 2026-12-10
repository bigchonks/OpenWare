/** The ids of the pages from the one with id `from` to the one with id `to`, in document order;
 * only `to` when `from` is not in `list`. */
export function rangeIds(list: { id: string }[], from: string | null, to: string): string[] {
	const end = list.findIndex((page) => page.id === to);
	const found = list.findIndex((page) => page.id === from);
	const start = found === -1 ? end : found;
	const [low, high] = start < end ? [start, end] : [end, start];
	return list.slice(low, high + 1).map((page) => page.id);
}
