/** A card: the top it would like to stand at, and how high it is. */
interface Card {
	readonly wanted: number;
	readonly height: number;
}

/** The tops of cards that stand under one another, `gap` apart, each at the top it wants or below those that want a higher one. */
export function stackCards(cards: readonly Card[], gap: number): number[] {
	const tops = cards.map(({ wanted }) => wanted);
	const inOrder = [...cards.entries()].sort(([, one], [, other]) => one.wanted - other.wanted);
	let free = Number.NEGATIVE_INFINITY;
	for (const [at, { wanted, height }] of inOrder) {
		const top = Math.max(wanted, free);
		tops[at] = top;
		free = top + height + gap;
	}
	return tops;
}
