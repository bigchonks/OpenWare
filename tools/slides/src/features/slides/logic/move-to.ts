/** `items` with the selected ones together, in their order, so that the first of them is at `index`. */
export function moveTo<Item>(
	items: readonly Item[],
	selected: ReadonlySet<Item>,
	index: number,
): Item[] {
	const others = items.filter((item) => !selected.has(item));
	const moved = items.filter((item) => selected.has(item));
	return others.toSpliced(index, 0, ...moved);
}
