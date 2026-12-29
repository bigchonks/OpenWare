import type { PressPlace } from "@openware/tool-sdk/headless";
import { wordInside } from "./boundaries.ts";
import { currentDocument } from "./document.ts";
import { cursorArea, type PagePoint } from "./hit-test.ts";
import { readInline } from "./inline.ts";
import { option } from "./options.ts";
import { lengthOf, paragraphAt, sameWhere } from "./places.ts";
import { compareSpots, cursorAt } from "./selection.ts";
import { shownLayout } from "./shown-layout.ts";
import type { ParagraphBlock } from "./stories.ts";

/** How far past the end of a paragraph the pointer is on its mark, as a part of the height of its text. */
const MARK_START = 1 / 3;

/** Whether a paragraph's mark can be selected: not before a table, and not the last one's. */
export function hasMarkToTake({ story, number }: ParagraphBlock): boolean {
	const { blocks, paragraphs } = story;
	const paragraph = paragraphs[number - 1];
	if (paragraph === undefined) return false;
	return blocks[blocks.indexOf(paragraph) + 1]?.kind === "paragraph";
}

/** The word that a place is inside, or at whose start it is. */
function wordFrom(place: PressPlace): readonly [number, number] | undefined {
	const { text } = readInline(paragraphAt(currentDocument(), place).element);
	return wordInside(text, place.offset + 1);
}

/** The word that a place is inside, or undefined at its edges. */
function wordAt(place: PressPlace): readonly [number, number] | undefined {
	const { text } = readInline(paragraphAt(currentDocument(), place).element);
	return wordInside(text, place.offset);
}

/** Two places, the first before the other, moved out to the ends of their words once there is more than one between them. */
function wholeWords(start: PressPlace, end: PressPlace): [PressPlace, PressPlace] {
	const [, wordEnd = start.offset] = wordFrom(start) ?? [];
	const isInWord = compareSpots(end, { ...start, offset: wordEnd }) <= 0;
	if (isInWord) return [start, end];
	const [first = start.offset] = wordAt(start) ?? [];
	const [, last = end.offset] = wordAt(end) ?? [];
	return [
		{ ...start, offset: first },
		{ ...end, offset: last },
	];
}

/** Whether the pointer is on the mark at the end of the paragraph that a place is in. */
function isOnMark(place: PressPlace, point: PagePoint): boolean {
	const paragraph = paragraphAt(currentDocument(), place);
	if (place.offset < lengthOf(paragraph) || !hasMarkToTake(paragraph)) return false;
	const end = cursorArea(shownLayout(), cursorAt(place));
	return end?.page === point.page && point.x > end.left + end.height * MARK_START;
}

/** Where a selection starts and ends that the pointer drags from one place to another at a point, as the options have it take whole words and the marks of paragraphs. */
export function draggedPlaces(
	from: PressPlace,
	to: PressPlace,
	point: PagePoint,
): readonly [PressPlace, PressPlace] {
	if (!sameWhere(from.in, to.in)) return [from, to];
	const isForward = compareSpots(from, to) < 0;
	if (isForward && option("smartParagraph") && isOnMark(to, point)) {
		const [start] = option("selectWholeWord") ? wholeWords(from, to) : [from];
		return [start, { ...to, paragraph: to.paragraph + 1, offset: 0 }];
	}
	if (!option("selectWholeWord")) return [from, to];
	if (isForward) return wholeWords(from, to);
	const [start, end] = wholeWords(to, from);
	return [end, start];
}
