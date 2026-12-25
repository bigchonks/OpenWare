/** Where the chosen items of a list go: one place on or all the way, towards its end or its start. */
export type OrderMove = "forward" | "to-front" | "backward" | "to-back";

/** Each chosen item one place nearer the end, unless only chosen ones are after it. */
function movedOn<Item>(items: readonly Item[], chosen: ReadonlySet<Item>): Item[] {
	const moved = [...items];
	for (let at = moved.length - 1; at > 0; at -= 1) {
		const [item, next] = moved.slice(at - 1, at + 1);
		if (item === undefined || next === undefined) continue;
		if (chosen.has(item) && !chosen.has(next)) moved.splice(at - 1, 2, next, item);
	}
	return moved;
}

/** A list from back to front with its chosen items moved, which keep their order among themselves. */
export function reordered<Item>(
	items: readonly Item[],
	chosen: ReadonlySet<Item>,
	move: OrderMove,
): Item[] {
	const moving = items.filter((item) => chosen.has(item));
	const staying = items.filter((item) => !chosen.has(item));
	switch (move) {
		case "forward":
			return movedOn(items, chosen);
		case "backward":
			return movedOn(items.toReversed(), chosen).toReversed();
		case "to-front":
			return [...staying, ...moving];
		case "to-back":
			return [...moving, ...staying];
	}
}
