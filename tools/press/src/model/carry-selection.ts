import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { carryPlaces } from "./carry-places.ts";
import { holdsObject } from "./drawing.ts";
import { readInline } from "./inline.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { objectAround, storyAt } from "./places.ts";
import { cursorAt, type Selection, type Spot } from "./selection.ts";
import type { Story } from "./stories.ts";

function anchorOf({ drawings }: OpenDocument, name: string): AnchoredDrawing | undefined {
	return drawings.find(({ drawing }) => holdsObject(drawing, name));
}

function textsOf({ paragraphs }: Story) {
	return paragraphs.map(({ element }) => ({ element, text: readInline(element).text }));
}

/** Where a spot of a text is once the text changed: as near as can be where it stood in what changed. */
function carriedSpot(spot: Spot, before: Story, after: Story): Spot {
	const place = { at: spot.paragraph - 1, start: spot.offset, end: spot.offset };
	const texts = textsOf(after);
	const [carried] = carryPlaces([place], textsOf(before), texts);
	if (carried !== undefined) return { paragraph: carried.at + 1, offset: carried.start };
	const paragraph = Math.min(spot.paragraph, texts.length);
	return { paragraph, offset: Math.min(spot.offset, texts[paragraph - 1]?.text.length ?? 0) };
}

/** A range of a text once the document changed. */
function carriedRange(before: OpenDocument, after: OpenDocument, range: PressRange): PressRange {
	const stories = [storyAt(before, range.in), storyAt(after, range.in)] as const;
	const from = carriedSpot({ paragraph: range.paragraph, offset: range.start }, ...stories);
	const to = carriedSpot({ paragraph: range.to, offset: range.end }, ...stories);
	return {
		in: range.in,
		...{ paragraph: from.paragraph, start: from.offset },
		...{ to: to.paragraph, end: to.offset },
	};
}

/** The start of the text that an object which a change took away was anchored in. */
function startAround(before: OpenDocument, lost: string): Selection {
	const where = anchorOf(before, lost)?.paragraph.story.where ?? null;
	const start: PressPlace = { in: where, paragraph: 1, offset: 0 };
	return cursorAt(start);
}

/** What is selected once a change beside it is made: the same text or objects, or a cursor near where they were. */
export function carrySelection(
	before: OpenDocument,
	after: OpenDocument,
	selected: Selection,
): Selection {
	if (selected.kind === "cells") return selected;
	const inside = selected.kind === "text" ? objectAround(selected.in) : undefined;
	const names = selected.kind === "text" ? [inside ?? []].flat() : selected.names;
	const lost = names.find((name) => anchorOf(after, name) === undefined);
	if (lost !== undefined) return startAround(before, lost);
	if (selected.kind === "objects") return selected;
	const stories = [storyAt(before, selected.in), storyAt(after, selected.in)] as const;
	const anchor = carriedSpot(selected.anchor, ...stories);
	const head = carriedSpot(selected.head, ...stories);
	const hasMoved = [
		[anchor, selected.anchor],
		[head, selected.head],
	].some(([to, from]) => to?.paragraph !== from?.paragraph || to?.offset !== from?.offset);
	const others = selected.others?.map((range) => carriedRange(before, after, range));
	if (others !== undefined && others.length > 0) return { ...selected, anchor, head, others };
	return hasMoved ? { ...selected, anchor, head } : selected;
}
