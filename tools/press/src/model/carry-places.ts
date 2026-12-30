import { alignItems, type Gap } from "./aligned-items.ts";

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

/** Where a place in the text of several paragraphs, joined by line ends, is among them. */
function placeAt(paragraphs: Paragraphs, place: number): { at: number; offset: number } {
	const starts = startsOf(paragraphs);
	const at = starts.findLastIndex((start) => start <= place);
	return { at, offset: place - (starts[at] ?? 0) };
}

/** Carries a place over a change that splits, joins, adds or removes paragraphs. */
function carryAcross(place: TextPlace, before: Paragraphs, after: Paragraphs): TextPlace[] {
	const from = startsOf(before)[place.at] ?? 0;
	const stretch = { start: from + place.start, end: from + place.end };
	const shift = shiftOf(joined(before), joined(after), stretch);
	if (shift === undefined) return [];
	const { at, offset } = placeAt(after, stretch.start + shift);
	return [{ ...place, at, start: offset, end: offset + place.end - place.start }];
}

/** Carries a place over a change that leaves as many paragraphs as there were. */
function carryWithin(place: TextPlace, before: Paragraphs, after: Paragraphs): TextPlace[] {
	const shift = shiftOf(before[place.at]?.text ?? "", after[place.at]?.text ?? "", place);
	if (shift === undefined) return [];
	return [{ ...place, start: place.start + shift, end: place.end + shift }];
}

function isSameParagraph(one: TextParagraph, other: TextParagraph): boolean {
	return one.element === other.element;
}

/** The paragraphs in a gap between those that a change left alone, before it and after it. */
function changedIn({ from, to, otherFrom, otherTo }: Gap, before: Paragraphs, after: Paragraphs) {
	return [before.slice(from, to), after.slice(otherFrom, otherTo)] as const;
}

/** Carries a place in a gap over what changed there, both counted from the gap's start. */
function carryInGap(place: TextPlace, before: Paragraphs, after: Paragraphs): TextPlace[] {
	if (after.length === 0) return [];
	const carry = before.length === after.length ? carryWithin : carryAcross;
	return carry(place, before, after);
}

/** Where places in the paragraphs of a document are after a change to it, without those whose own text it changed. */
export function carryPlaces<Place extends TextPlace>(
	places: readonly Place[],
	before: Paragraphs,
	after: Paragraphs,
): Place[] {
	const { same, gaps } = alignItems(before, after, isSameParagraph);
	return places.flatMap((place) => {
		const kept = same.get(place.at);
		if (kept !== undefined) return [{ ...place, at: kept }];
		const gap = gaps.find(({ from, to }) => from <= place.at && place.at < to);
		if (gap === undefined) return [];
		const inGap = { ...place, at: place.at - gap.from };
		const carried = carryInGap(inGap, ...changedIn(gap, before, after));
		return carried.map((each) => ({ ...place, ...each, at: each.at + gap.otherFrom }));
	});
}

/** Where a place whose own text a change took away is best put: where that text started to change. */
function nearestIn(place: TextPlace, before: Paragraphs, after: Paragraphs) {
	const isWithin = before.length === after.length;
	const [old, now] = isWithin
		? [before.slice(place.at, place.at + 1), after.slice(place.at, place.at + 1)]
		: [before, after];
	const [text, changed] = [joined(old), joined(now)];
	const shortest = Math.min(text.length, changed.length);
	const nearest = placeAt(
		now,
		countSame(shortest, (index) => text[index] === changed[index]),
	);
	return isWithin ? { ...nearest, at: place.at } : nearest;
}

/** Where a cursor in the paragraphs of a text is after a change to it, as near as can be to where it stood in what changed. */
export function carryCursor(
	{ at, offset }: { readonly at: number; readonly offset: number },
	before: Paragraphs,
	after: Paragraphs,
): { readonly at: number; readonly offset: number } {
	const place = { at, start: offset, end: offset };
	const [carried] = carryPlaces([place], before, after);
	if (carried !== undefined) return { at: carried.at, offset: carried.start };
	const { gaps } = alignItems(before, after, isSameParagraph);
	const gap = gaps.find(({ from, to }) => from <= at && at < to);
	const next = gap?.otherFrom ?? 0;
	if (gap !== undefined && gap.otherTo > next) {
		const [old, now] = changedIn(gap, before, after);
		const nearest = nearestIn({ ...place, at: at - gap.from }, old, now);
		return { at: next + nearest.at, offset: nearest.offset };
	}
	const last = after.length - 1;
	return next <= last
		? { at: next, offset: 0 }
		: { at: last, offset: after[last]?.text.length ?? 0 };
}
