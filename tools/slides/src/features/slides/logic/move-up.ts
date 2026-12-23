/** `items` with each selected one a place further up, except those with no other above them to pass. */
export function moveUp<Item>(items: readonly Item[], selected: ReadonlySet<Item>): Item[] {
	const moved = [...items];
	for (const [index, item] of items.entries()) {
		const above = moved[index - 1];
		if (above === undefined || !selected.has(item) || selected.has(above)) continue;
		moved[index - 1] = item;
		moved[index] = above;
	}
	return moved;
}
