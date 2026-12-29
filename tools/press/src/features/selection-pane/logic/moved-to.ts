/** A list with one of its items at another place in it, counted from 0. */
export function movedTo<Item>(items: readonly Item[], item: Item, place: number): Item[] {
	const others = items.filter((each) => each !== item);
	return others.toSpliced(place, 0, item);
}
