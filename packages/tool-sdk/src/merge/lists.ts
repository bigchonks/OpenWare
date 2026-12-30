// Merges what two sides made of one list. An item both sides kept is merged with itself, one that
// either side took out is gone, and what each side put in stays.

/** What a merge has to know of the items of a list. */
export interface Items<T> {
	/** Equal for items that are the same. */
	key(item: T): string;
	/** From 0, for two items that are not versions of each other, to 1. */
	likeness(a: T, b: T): number;
	merge(base: T, mine: T, theirs: T): T;
	/**
	 * Whether equal items are one and the same thing, as a slide is: one that both put in is there
	 * once, and one that is gone here and new there was moved. Words are not.
	 */
	unique: boolean;
}

/** The largest table of comparisons that is worked out whole. */
const TABLE = 250_000;
const LIKE_TABLE = 2_500;
/** How alike two items must be to count as one that was changed, where there are others. */
const ALIKE = 0.3;
const NONE = -1;

interface Range {
	from: number;
	to: number;
	sideFrom: number;
	sideTo: number;
}

/**
 * The pairs of the best alignment in a range, by dynamic programming: those whose scores add up to
 * the most, in order. A score of 0 is no pair.
 */
function bestPairs(range: Range, score: (base: number, side: number) => number) {
	const rows = range.to - range.from;
	const columns = range.sideTo - range.sideFrom;
	const width = columns + 1;
	const best = new Float64Array((rows + 1) * width);
	const scores = new Float64Array(rows * columns);
	const at = (row: number, column: number) => best[row * width + column] as number;
	for (let row = rows - 1; row >= 0; row -= 1)
		for (let column = columns - 1; column >= 0; column -= 1) {
			const paired = score(range.from + row, range.sideFrom + column);
			scores[row * columns + column] = paired;
			best[row * width + column] = Math.max(
				at(row + 1, column),
				at(row, column + 1),
				paired > 0 ? paired + at(row + 1, column + 1) : 0,
			);
		}
	const pairs: [number, number][] = [];
	let row = 0;
	let column = 0;
	while (row < rows && column < columns) {
		const paired = scores[row * columns + column] as number;
		if (paired > 0 && at(row, column) === paired + at(row + 1, column + 1)) {
			pairs.push([range.from + row, range.sideFrom + column]);
			row += 1;
			column += 1;
		} else if (at(row + 1, column) >= at(row, column + 1)) row += 1;
		else column += 1;
	}
	return pairs;
}

/** Pairs of the items that are in a long range once on both sides, as far as their order agrees. */
function uniquePairs(base: string[], side: string[], range: Range): [number, number][] {
	const once = (keys: string[], from: number, to: number) => {
		const places = new Map<string, number>();
		for (let index = from; index < to; index += 1) {
			const key = keys[index] as string;
			places.set(key, places.has(key) ? NONE : index);
		}
		return places;
	};
	const inSide = once(side, range.sideFrom, range.sideTo);
	const candidates = [...once(base, range.from, range.to)].flatMap(([key, index]) => {
		const other = inSide.get(key) ?? NONE;
		return index === NONE || other === NONE ? [] : [[index, other] as [number, number]];
	});
	// The longest run of them whose places in the side rise.
	const tails: number[] = [];
	const before = new Array<number>(candidates.length).fill(NONE);
	for (const [index, [, place]] of candidates.entries()) {
		let low = 0;
		let high = tails.length;
		while (low < high) {
			const middle = (low + high) >> 1;
			if ((candidates[tails[middle] as number] as [number, number])[1] < place) low = middle + 1;
			else high = middle;
		}
		before[index] = low === 0 ? NONE : (tails[low - 1] as number);
		tails[low] = index;
	}
	const pairs: [number, number][] = [];
	for (let index = tails.at(-1) ?? NONE; index !== NONE; index = before[index] as number)
		pairs.push(candidates[index] as [number, number]);
	return pairs.reverse();
}

/** For each item of the base, where the side has it, or -1 where the side took it out. */
function align<T>(baseItems: T[], sideItems: T[], items: Items<T>, keys: [string[], string[]]) {
	const [base, side] = keys;
	const places = new Array<number>(base.length).fill(NONE);
	const same = (a: number, b: number) => (base[a] === side[b] ? 1 : 0);

	function changed(range: Range): void {
		const rows = range.to - range.from;
		const columns = range.sideTo - range.sideFrom;
		if (rows === 0 || columns === 0) return;
		const likeness = (a: number, b: number) => items.likeness(baseItems[a] as T, sideItems[b] as T);
		if (rows === 1 && columns === 1) {
			if (likeness(range.from, range.sideFrom) > 0) places[range.from] = range.sideFrom;
			return;
		}
		if (rows * columns > LIKE_TABLE) return;
		const score = (a: number, b: number) => {
			const like = likeness(a, b);
			return like > ALIKE ? like : 0;
		};
		for (const [a, b] of bestPairs(range, score)) places[a] = b;
	}

	function between(range: Range, pairs: [number, number][], inner: (gap: Range) => void): void {
		let { from, sideFrom } = range;
		for (const [a, b] of [...pairs, [range.to, range.sideTo] as [number, number]]) {
			inner({ from, to: a, sideFrom, sideTo: b });
			if (a < range.to) places[a] = b;
			from = a + 1;
			sideFrom = b + 1;
		}
	}

	function search(range: Range, narrowed: boolean): void {
		let { from, to, sideFrom, sideTo } = range;
		while (from < to && sideFrom < sideTo && same(from, sideFrom)) places[from++] = sideFrom++;
		while (from < to && sideFrom < sideTo && same(to - 1, sideTo - 1)) places[--to] = --sideTo;
		const rest = { from, to, sideFrom, sideTo };
		if ((to - from) * (sideTo - sideFrom) <= TABLE) {
			between(rest, bestPairs(rest, same), changed);
			return;
		}
		const pairs = narrowed ? [] : uniquePairs(base, side, rest);
		if (pairs.length === 0) changed(rest);
		else between(rest, pairs, (gap) => search(gap, true));
	}

	search({ from: 0, to: base.length, sideFrom: 0, sideTo: side.length }, false);
	return places;
}

/** One side of a merge: where it has the base's items, and what it put in before each. */
interface Side<T> {
	places: number[];
	added: { item: T; key: string }[][];
	/** How often each item was put in. */
	counts: Map<string, number>;
}

function sideOf<T>(base: T[], side: T[], items: Items<T>, baseKeys: string[]): Side<T> {
	const keys = side.map((item) => items.key(item));
	const places = align(base, side, items, [baseKeys, keys]);
	const added: Side<T>["added"] = Array.from({ length: base.length + 1 }, () => []);
	const counts = new Map<string, number>();
	let next = 0;
	let slot = 0;
	const take = (to: number) => {
		for (; next < to; next += 1) {
			const key = keys[next] as string;
			added[slot]?.push({ item: side[next] as T, key });
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
	};
	for (const [index, place] of places.entries()) {
		if (place === NONE) continue;
		take(place);
		next = place + 1;
		slot = index + 1;
	}
	take(side.length);
	return { places, added, counts };
}

const sameItems = (a: readonly { key: string }[], b: readonly { key: string }[]) =>
	a.length === b.length && a.every(({ key }, index) => key === b[index]?.key);

/** Merges `mine` and `theirs`, both made from `base`. Where they cannot both be, `mine` is kept. */
export function mergeLists<T>(base: T[], mine: T[], theirs: T[], items: Items<T>): T[] {
	const keys = base.map((item) => items.key(item));
	const [me, them] = [sideOf(base, mine, items, keys), sideOf(base, theirs, items, keys)];
	const gone = (side: Side<T>, index: number) => side.places[index] === NONE;
	/** The items neither side has where they were: moved or taken out, by both. */
	const left = new Set(
		items.unique ? keys.filter((_, index) => gone(me, index) && gone(them, index)) : [],
	);
	const result: T[] = [];

	/** Theirs, without what I put there too, moved elsewhere or took out. */
	function theirsAt(slot: number, mineHere: readonly { key: string }[]): T[] {
		const seen = new Map<string, number>();
		if (!items.unique && !sameItems(mineHere, them.added[slot] ?? [])) mineHere = [];
		for (const { key } of mineHere) seen.set(key, (seen.get(key) ?? 0) + 1);
		return (them.added[slot] ?? []).flatMap(({ item, key }) => {
			const twice = seen.get(key) ?? 0;
			if (twice > 0) seen.set(key, twice - 1);
			return twice > 0 || left.has(key) ? [] : [item];
		});
	}

	function add(slot: number): void {
		// What I moved and they took out stays out.
		const my = (me.added[slot] ?? []).filter(({ key }) => !left.has(key) || them.counts.has(key));
		// Both put something else in place of the same item, which neither only moved.
		const key = keys[slot];
		const replaced =
			key !== undefined &&
			gone(me, slot) &&
			gone(them, slot) &&
			!(items.unique && (me.counts.has(key) || them.counts.has(key))) &&
			(me.added[slot] ?? []).length > 0;
		if (!replaced) result.push(...theirsAt(slot, me.added[slot] ?? []));
		result.push(...my.map(({ item }) => item));
	}

	for (const [index, item] of base.entries()) {
		add(index);
		if (gone(me, index) || gone(them, index)) continue;
		const [m, t] = [mine[me.places[index] as number], theirs[them.places[index] as number]];
		result.push(items.merge(item, m as T, t as T));
	}
	add(base.length);
	return result;
}
