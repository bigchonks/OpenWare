/** How objects move in the drawing order: in front of or behind all the others, or one place. */
export type OrderMove = "front" | "forward" | "backward" | "back";

type IsMoved<Item> = (item: Item) => boolean;

/** Each moved item one place later, past the next item that stays. Those at the end already stay there. */
function oneLater<Item>(items: readonly Item[], isMoved: IsMoved<Item>): Item[] {
	const later = [...items];
	// From the end, so that moved items beside each other move together.
	for (const [index, item] of [...items.entries()].reverse()) {
		const next = later[index + 1];
		if (next === undefined || !isMoved(item) || isMoved(next)) continue;
		later.splice(index, 2, next, item);
	}
	return later;
}

/** `items`, which are back to front, after a move of those `isMoved` holds for. They keep their order among themselves. */
export function movedInOrder<Item>(
	items: readonly Item[],
	isMoved: IsMoved<Item>,
	move: OrderMove,
): Item[] {
	const moved = items.filter(isMoved);
	const others = items.filter((item) => !isMoved(item));
	switch (move) {
		case "front":
			return [...others, ...moved];
		case "back":
			return [...moved, ...others];
		case "forward":
			return oneLater(items, isMoved);
		case "backward":
			return oneLater(items.toReversed(), isMoved).reverse();
	}
}
