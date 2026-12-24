/** A paragraph as places are followed through changes: an element that a change replaces, and its text. */
export interface TextParagraph {
	readonly element: object;
	readonly text: string;
}

/** A stretch of the text of one of a list of paragraphs. */
export interface TextPlace {
	/** The paragraph's place in the list, from 0. */
	readonly at: number;
	readonly start: number;
	readonly end: number;
}

type Paragraphs = readonly TextParagraph[];

/** How many numbers from 0 on hold for `isSame` before the first that does not, `most` at the most. */
function countSame(most: number, isSame: (index: number) => boolean): number {
	let count = 0;
	while (count < most && isSame(count)) count += 1;
	return count;
}

/** How far a stretch of a text moves as the text becomes another, or undefined when it changes itself. */
function shiftOf(before: string, after: string, { start, end }: Omit<TextPlace, "at">) {
	const shortest = Math.min(before.length, after.length);
	const head = countSame(shortest, (index) => before[index] === after[index]);
	if (end <= head) return 0;
	const tail = countSame(
		shortest - head,
		(index) => before.at(-1 - index) === after.at(-1 - index),
	);
	return start >= before.length - tail ? after.length - before.length : undefined;
}

/** Where each paragraph starts in the text of them all, joined by line ends. */
function startsOf(paragraphs: Paragraphs): number[] {
	let next = 0;
	return paragraphs.map(({ text }) => {
		const start = next;
		next += text.length + 1;
		return start;
	});
}

function joined(paragraphs: Paragraphs): string {
	return paragraphs.map(({ text }) => text).join("\n");
}

/** Carries a place over a change that splits, joins, adds or removes paragraphs. */
function carryAcross(place: TextPlace, before: Paragraphs, after: Paragraphs): TextPlace[] {
	const from = startsOf(before)[place.at] ?? 0;
	const stretch = { start: from + place.start, end: from + place.end };
	const shift = shiftOf(joined(before), joined(after), stretch);
	if (shift === undefined) return [];
	const start = stretch.start + shift;
	const starts = startsOf(after);
	const at = starts.findLastIndex((each) => each <= start);
	const offset = start - (starts[at] ?? 0);
	return [{ ...place, at, start: offset, end: offset + place.end - place.start }];
}

/** Carries a place over a change that leaves as many paragraphs as there were. */
function carryWithin(place: TextPlace, before: Paragraphs, after: Paragraphs): TextPlace[] {
	const shift = shiftOf(before[place.at]?.text ?? "", after[place.at]?.text ?? "", place);
	if (shift === undefined) return [];
	return [{ ...place, start: place.start + shift, end: place.end + shift }];
}

/** Where places in the paragraphs of a document are after a change to it, without those whose own text it changed. */
export function carryPlaces<Place extends TextPlace>(
	places: readonly Place[],
	before: Paragraphs,
	after: Paragraphs,
): Place[] {
	const shortest = Math.min(before.length, after.length);
	const isSame = (one: number, other: number) =>
		before.at(one)?.element === after.at(other)?.element;
	const head = countSame(shortest, (index) => isSame(index, index));
	const tail = countSame(shortest - head, (index) => isSame(-1 - index, -1 - index));
	const changed = before.slice(head, before.length - tail);
	const changedTo = after.slice(head, after.length - tail);
	const carry = changed.length === changedTo.length ? carryWithin : carryAcross;
	return places.flatMap((place) => {
		if (place.at < head) return [place];
		if (place.at >= before.length - tail) {
			return [{ ...place, at: place.at + after.length - before.length }];
		}
		const carried = carry({ ...place, at: place.at - head }, changed, changedTo);
		return carried.map((each) => ({ ...place, ...each, at: each.at + head }));
	});
}
