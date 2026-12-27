/** The length from which two mistakes in a word still leave it likely to be meant. */
const LONG_WORD = 5;

/** The distances from the first letters of one word to those of another, by how many of the other's there are. */
type Distances = readonly number[];

function at(distances: Distances | undefined, count: number): number {
	return distances?.[count] ?? Number.POSITIVE_INFINITY;
}

/** The distances with one letter more of `one`, its letter `row`, after those with fewer. */
function nextDistances(one: string, other: string, before: readonly Distances[]): Distances {
	const row = before.length;
	const letter = one[row - 1];
	const last = before[row - 1];
	const next = [row];
	for (let column = 1; column <= other.length; column += 1) {
		const changed = letter === other[column - 1] ? 0 : 1;
		const isSwapped = letter === other[column - 2] && one[row - 2] === other[column - 1];
		const swapped = isSwapped ? at(before[row - 2], column - 2) : Number.POSITIVE_INFINITY;
		const oneMore = Math.min(at(last, column), at(next, column - 1), swapped) + 1;
		next.push(Math.min(oneMore, at(last, column - 1) + changed));
	}
	return next;
}

/** How many letters to add, drop, change or swap with the next one make one word of another. */
function editDistance(one: string, other: string): number {
	const distances: Distances[] = [Array.from({ length: other.length + 1 }, (_, count) => count)];
	while (distances.length <= one.length) distances.push(nextDistances(one, other, distances));
	return at(distances.at(-1), other.length);
}

/** A word with a capital first letter where the one it is to replace has one. */
function capitalisedLike(word: string, replaced: string): string {
	const first = replaced.charAt(0);
	const isCapital = first !== first.toLowerCase();
	return isCapital ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}

/** Those of `words` that a misspelt word may be meant to be, the closest first. */
export function closeWords(misspelt: string, words: readonly string[]): string[] {
	const written = misspelt.toLowerCase();
	const most = written.length < LONG_WORD ? 1 : 2;
	return words
		.filter((word) => Math.abs(word.length - written.length) <= most)
		.map((word) => ({ word, distance: editDistance(written, word.toLowerCase()) }))
		.filter(({ distance }) => distance <= most)
		.sort((one, other) => one.distance - other.distance)
		.map(({ word }) => capitalisedLike(word, misspelt));
}
