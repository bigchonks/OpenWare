import type { PressRange } from "@openware/tool-sdk/headless";
import { endSection } from "./edit-sections.ts";
import { replaceRange } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { lengthOf, paragraphIn } from "./places.ts";
import { compareSpots, type Selection, type Spot } from "./selection.ts";

/** A document with a section that starts or ends at a place of its body. */
export interface Parted {
	readonly document: OpenDocument;
	/** The number of the section's first paragraph. */
	readonly first: number;
	/** What was selected, where it is now. */
	readonly selected: Selection;
}

/** A document and what is selected in it. */
interface Selected {
	readonly document: OpenDocument;
	readonly selected: Selection;
}

/** A document with one of the body's paragraphs split in two. */
function splitAt(document: OpenDocument, { paragraph, offset }: Spot): OpenDocument {
	const place = { in: null, paragraph, start: offset, to: paragraph, end: offset };
	return openDocument(replaceRange(document, place, "\n").pack);
}

/** A document with a section that ends with a paragraph of the body, unless one does or there is none. The section after it starts as `start` says. */
function endWith(document: OpenDocument, paragraph: number, start: string): OpenDocument {
	const isEnd = document.sections.some(({ last }) => last === paragraph);
	if (isEnd || paragraph < 1 || paragraph >= document.body.paragraphs.length) return document;
	return openDocument(endSection(document, paragraph, start));
}

/** Whether a table stands right before a paragraph, which leaves a break before that no paragraph to end. */
function isAfterTable({ body }: OpenDocument, paragraph: number): boolean {
	const { blocks } = body;
	return blocks[blocks.indexOf(paragraphIn(body, paragraph)) - 1]?.kind === "table";
}

/** Has a section end right before a spot of the body, in the paragraph before it where the spot starts its own. */
function endBefore(document: OpenDocument, spot: Spot, start: string) {
	const { paragraph, offset } = spot;
	if (offset > 0 || isAfterTable(document, paragraph)) {
		const split = splitAt(document, spot);
		return { document: endWith(split, paragraph, start), isSplit: true };
	}
	return { document: endWith(document, paragraph - 1, start), isSplit: false };
}

/** Has a section end right after the text before a spot of the body. */
function endAfter(document: OpenDocument, spot: Spot, start: string): OpenDocument {
	const isWhole = spot.offset === lengthOf(paragraphIn(document.body, spot.paragraph));
	if (isWhole && spot.offset > 0) return endWith(document, spot.paragraph, start);
	return endBefore(document, spot, start).document;
}

/** Where a spot is once the paragraph at `split` is two. */
function movedSpot(spot: Spot, split: Spot): Spot {
	if (compareSpots(spot, split) < 0) return spot;
	const offset = spot.paragraph === split.paragraph ? spot.offset - split.offset : spot.offset;
	return { paragraph: spot.paragraph + 1, offset };
}

/** What is selected once the paragraph of the body at `split` is two. */
function movedSelection(selected: Selection, split: Spot): Selection {
	if (selected.kind !== "text" || selected.in !== null) return selected;
	const { anchor, head } = selected;
	return { ...selected, anchor: movedSpot(anchor, split), head: movedSpot(head, split) };
}

/** Starts a section at a spot of the body, `start` telling how, a value of w:type. A spot that starts a section already splits nothing. */
export function startSectionAt(
	{ document, selected }: Selected,
	spot: Spot,
	start: string,
): Parted {
	const parted = endBefore(document, spot, start);
	if (!parted.isSplit) return { document: parted.document, first: spot.paragraph, selected };
	return {
		document: parted.document,
		first: spot.paragraph + 1,
		selected: movedSelection(selected, spot),
	};
}

/** The spot that selected text starts at: the next paragraph where it takes no more of its first than the end. */
function firstSpot({ body }: OpenDocument, { paragraph, start, to, end }: PressRange): Spot {
	const own = { paragraph, offset: start };
	const next = { paragraph: paragraph + 1, offset: 0 };
	const isAtEnd = start > 0 && start === lengthOf(paragraphIn(body, paragraph));
	return isAtEnd && compareSpots(next, { paragraph: to, offset: end }) < 0 ? next : own;
}

/** Puts a range of the body in a section of its own, as far as it is not in one. That and the one after it start as `start` says. */
export function partSection(selected: Selected, range: PressRange, start: string): Parted {
	const { document } = selected;
	const end = { paragraph: range.to, offset: range.end };
	const ended = endAfter(document, end, start);
	const spot = firstSpot(document, range);
	return startSectionAt({ ...selected, document: ended }, spot, start);
}
