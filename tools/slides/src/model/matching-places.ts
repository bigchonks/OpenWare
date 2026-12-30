/** The largest table of comparisons that is worked out, so that a long text does not hold up the tool. */
const LARGEST_TABLE = 4_000_000;

/** Stands for an item that has no match. */
export const GONE = -1;

/** The part of two lists between what they have in common at their starts and at their ends. */
interface Middle {
	readonly start: number;
	readonly rows: number;
	readonly columns: number;
}

/** How many items two lists of the lengths given have in common from the start, as `isSame` compares them. */
function countShared(most: number, isSame: (at: number) => boolean): number {
	let count = 0;
	while (count < most && isSame(count)) count += 1;
	return count;
}

/** For each pair of places in the middle, the length of the longest list of items that both have from there on. */
function sharedLengths(
	{ rows, columns }: Middle,
	isSame: (row: number, column: number) => boolean,
): (row: number, column: number) => number {
	const width = columns + 1;
	const lengths = new Uint16Array((rows + 1) * width);
	const lengthAt = (row: number, column: number) => lengths[row * width + column] ?? 0;
	for (let row = rows - 1; row >= 0; row -= 1) {
		for (let column = columns - 1; column >= 0; column -= 1) {
			lengths[row * width + column] = isSame(row, column)
				? lengthAt(row + 1, column + 1) + 1
				: Math.max(lengthAt(row + 1, column), lengthAt(row, column + 1));
		}
	}
	return lengthAt;
}

/** Notes the matches in the middle of two lists. */
function matchMiddle(
	places: number[],
	middle: Middle,
	isSame: (row: number, column: number) => boolean,
): void {
	const { start, rows, columns } = middle;
	if (rows * columns > LARGEST_TABLE) return;
	const lengthAt = sharedLengths(middle, isSame);
	let [row, column] = [0, 0];
	while (row < rows && column < columns) {
		if (isSame(row, column)) {
			places[start + row] = start + column;
			row += 1;
			column += 1;
		} else if (lengthAt(row + 1, column) >= lengthAt(row, column + 1)) row += 1;
		else column += 1;
	}
}

/** For each item of a list, such as the characters of a text, where it is in the list that was made of it, or `GONE`. */
export function matchingPlaces(before: readonly string[], after: readonly string[]): number[] {
	const [shorter, added] = [Math.min(before.length, after.length), after.length - before.length];
	const start = countShared(shorter, (at) => before[at] === after[at]);
	const end = countShared(shorter - start, (at) => before.at(-1 - at) === after.at(-1 - at));
	const isInEnd = (at: number) => at >= before.length - end;
	const places = before.map((_, at) => {
		if (at < start) return at;
		return isInEnd(at) ? at + added : GONE;
	});
	const middle = {
		start,
		rows: before.length - end - start,
		columns: after.length - end - start,
	};
	matchMiddle(places, middle, (row, column) => before[start + row] === after[start + column]);
	return places;
}
