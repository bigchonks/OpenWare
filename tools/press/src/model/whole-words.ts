import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { wordInside } from "./boundaries.ts";
import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt, storyAt, wholeRange } from "./places.ts";

const LETTER = /[\p{L}\p{N}]/u;
/** What no space stands before. */
const CLOSING = /^[.,;:!?)]/;

function textAt(document: OpenDocument, place: PressPlace): string {
	return readInline(paragraphAt(document, place).element).text;
}

/** The ends of a range as places. */
function endsOf({ in: where, paragraph, start, to, end }: PressRange) {
	return [
		{ in: where, paragraph, offset: start },
		{ in: where, paragraph: to, offset: end },
	] as const;
}

/** Whether a range is all of its text. */
function isEverything(document: OpenDocument, range: PressRange): boolean {
	const whole = wholeRange(storyAt(document, range.in));
	const isFromStart = range.paragraph === whole.paragraph && range.start === whole.start;
	return isFromStart && range.to === whole.to && range.end === whole.end;
}

/** Whether a range, whose text is `text`, is made of words, none of them cut in two. All of a text is no part of a sentence, so no spaces are kept right around it. */
export function isWholeWords(document: OpenDocument, range: PressRange, text: string): boolean {
	const isEdge = (place: PressPlace) =>
		wordInside(textAt(document, place), place.offset) === undefined;
	const isCut = !endsOf(range).every(isEdge);
	return LETTER.test(text) && !isCut && !isEverything(document, range);
}

/** A range of whole words with one of the two spaces that cutting it would leave side by side, or with the one that it would leave before a sign such as a full stop. */
export function withLeftSpace(document: OpenDocument, range: PressRange): PressRange {
	const [first, last] = endsOf(range);
	const isAfterSpace = textAt(document, first)[range.start - 1] === " ";
	const after = textAt(document, last).slice(range.end);
	if (!isAfterSpace) return range;
	if (after.startsWith(" ")) return { ...range, end: range.end + 1 };
	return CLOSING.test(after) ? { ...range, start: range.start - 1 } : range;
}

/** Whether words pasted at a place of a text need a space on each side, so as not to touch a letter or a digit there. */
export function spacesAround(
	document: OpenDocument,
	place: PressPlace,
	{ first, last }: { readonly first: string; readonly last: string },
): { readonly before: boolean; readonly after: boolean } {
	const text = textAt(document, place);
	const before = text.slice(0, place.offset);
	const after = text.slice(place.offset);
	return {
		before: /[\p{L}\p{N}]$/u.test(before) && !/^\s/.test(first) && !CLOSING.test(first),
		after: /^[\p{L}\p{N}]/u.test(after) && !/[\s(]$/.test(last),
	};
}
