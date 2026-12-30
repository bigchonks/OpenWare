/** Items of two lists between those that both have: each list's from a place on and up to another. */
export interface Gap {
	readonly from: number;
	readonly to: number;
	readonly otherFrom: number;
	readonly otherTo: number;
}

/** What two lists have in common, in the order of both. */
export interface Alignment {
	/** The place in the second list of each item of the first that it has too. */
	readonly same: ReadonlyMap<number, number>;
	readonly gaps: readonly Gap[];
}

/** The most items that are skipped to find the next that both lists have, so that lists with nothing in common take no time. */
const MOST_SKIPPED = 500;

type Pair = readonly [number, number];

/** The nearest items after two places that are the same, skipping as few as can be of both lists together. */
function nextPair<Item>(
	one: readonly Item[],
	other: readonly Item[],
	[from, otherFrom]: Pair,
	isSame: (one: Item, other: Item) => boolean,
): Pair | undefined {
	const left = one.length - from + (other.length - otherFrom);
	for (let skipped = 0; skipped <= Math.min(left, MOST_SKIPPED); skipped += 1) {
		for (let ahead = 0; ahead <= skipped; ahead += 1) {
			const [at, otherAt] = [from + ahead, otherFrom + skipped - ahead];
			const [mine, theirs] = [one[at], other[otherAt]];
			if (mine !== undefined && theirs !== undefined && isSame(mine, theirs)) return [at, otherAt];
		}
	}
	return undefined;
}

/** How many items at the ends of two lists are the same. */
function sameAtEnd<Item>(
	one: readonly Item[],
	other: readonly Item[],
	isSame: (one: Item, other: Item) => boolean,
): number {
	const shortest = Math.min(one.length, other.length);
	let count = 0;
	while (count < shortest) {
		const [mine, theirs] = [one.at(-1 - count), other.at(-1 - count)];
		if (mine === undefined || theirs === undefined || !isSame(mine, theirs)) break;
		count += 1;
	}
	return count;
}

/** Finds the items that a list and another version of it both have, and the stretches between them. */
export function alignItems<Item>(
	one: readonly Item[],
	other: readonly Item[],
	isSame: (one: Item, other: Item) => boolean,
): Alignment {
	const same = new Map<number, number>();
	const gaps: Gap[] = [];
	const tail = sameAtEnd(one, other, isSame);
	const [rest, otherRest] = [one.slice(0, one.length - tail), other.slice(0, other.length - tail)];
	const ends: Pair = [rest.length, otherRest.length];
	let at: Pair = [0, 0];
	while (at[0] < ends[0] || at[1] < ends[1]) {
		const next = nextPair(rest, otherRest, at, isSame);
		const [to, otherTo] = next ?? ends;
		gaps.push({ from: at[0], to, otherFrom: at[1], otherTo });
		if (next !== undefined) same.set(to, otherTo);
		at = [to + 1, otherTo + 1];
	}
	for (let index = 0; index < tail; index += 1) same.set(ends[0] + index, ends[1] + index);
	const filled = gaps.filter(
		({ from, to, otherFrom, otherTo }) => to > from || otherTo > otherFrom,
	);
	return { same, gaps: filled };
}
