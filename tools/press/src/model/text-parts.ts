import type { PressRange } from "@openware/tool-sdk/headless";
import { wordInside } from "./boundaries.ts";
import type { Drawing } from "./drawing.ts";
import { OBJECT, readInline } from "./inline.ts";
import type { LookedPiece, Looks } from "./looks.ts";
import type { OpenDocument } from "./open-document.ts";
import { lengthOf, paragraphIn, storyAt } from "./places.ts";
import {
	type CellSelection,
	isEmpty,
	rangesOf,
	type Selection,
	type TextSelection,
} from "./selection.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";

/** The part of a paragraph that a command formats. */
export interface TextPart {
	readonly paragraph: ParagraphBlock;
	readonly from: number;
	readonly to: number;
	/** Whether the paragraph's mark is formatted with it. */
	readonly mark: boolean;
}

/** All of a paragraph. */
export function wholePart(paragraph: ParagraphBlock): TextPart {
	return { paragraph, from: 0, to: lengthOf(paragraph), mark: true };
}

/** Whether a part holds all the text of its paragraph. */
export function isWhole({ paragraph, from, to }: TextPart): boolean {
	return from === 0 && to === lengthOf(paragraph);
}

/** The pieces of text that a part holds any of, without its objects. */
export function piecesOf(looks: Looks, { paragraph, from, to }: TextPart): LookedPiece[] {
	return looks
		.paragraph(paragraph)
		.pieces.filter(({ start, text }) => start < to && from < start + text.length)
		.filter(({ text }) => text !== OBJECT);
}

/** The parts of a range that is not empty, the tables in it whole. */
export function partsOfRange(document: OpenDocument, range: PressRange): TextPart[] {
	const story = storyAt(document, range.in);
	const { blocks } = story;
	const first = paragraphIn(story, range.paragraph);
	const last = paragraphIn(story, range.to);
	const parts = blocks
		.slice(blocks.indexOf(first), blocks.indexOf(last) + 1)
		.flatMap((block): TextPart[] => {
			if (block.kind === "table") return block.rows.flatMap(partsOfRow);
			const from = block === first ? range.start : 0;
			const to = block === last ? range.end : lengthOf(block);
			// No selection goes past the last mark of a text, so one of all the text before takes it too.
			const endsText = block === blocks.at(-1) && from === 0 && to === lengthOf(block);
			return [{ paragraph: block, from, to, mark: block !== last || endsText }];
		});
	return parts.filter(({ from, to, mark }) => mark || from < to);
}

function partsOfRow({ cells }: { cells: readonly { story: ParagraphBlock["story"] }[] }) {
	return cells.flatMap(({ story }) => paragraphsWithin(story).map(wholePart));
}

/** All the text of cells. */
function partsOfCells(document: OpenDocument, { cells }: CellSelection): TextPart[] {
	return cells.flatMap((cell) => paragraphsWithin(storyAt(document, cell)).map(wholePart));
}

/** The word that a cursor is in, or nothing at its edges and outside words. */
function partsAtCursor(document: OpenDocument, { in: where, head }: TextSelection): TextPart[] {
	const paragraph = paragraphIn(storyAt(document, where), head.paragraph);
	const word = wordInside(readInline(paragraph.element).text, head.offset);
	return word === undefined ? [] : [{ paragraph, from: word[0], to: word[1], mark: false }];
}

function namesFrom(drawing: Drawing, names: ReadonlySet<string>, isInside = false): string[] {
	const isNamed = isInside || names.has(drawing.name);
	const inside = drawing.children.flatMap((child) => namesFrom(child, names, isNamed));
	return isNamed ? [drawing.name, ...inside] : inside;
}

/** All the text of the objects named and of those inside them. */
function partsOfObjects(document: OpenDocument, names: readonly string[]): TextPart[] {
	const chosen = new Set(names);
	return document.drawings.flatMap(({ drawing, stories }) =>
		namesFrom(drawing, chosen).flatMap((name) => {
			const story = stories.get(name);
			return story === undefined ? [] : paragraphsWithin(story).map(wholePart);
		}),
	);
}

/** The text that a command formats: what is selected, or the word the cursor is in. Empty when it formats what is typed next. */
export function selectedParts(document: OpenDocument, selected: Selection): TextPart[] {
	if (selected.kind === "objects") return partsOfObjects(document, selected.names);
	if (selected.kind === "cells") return partsOfCells(document, selected);
	if (isEmpty(selected)) return partsAtCursor(document, selected);
	return rangesOf(selected).flatMap((range) => partsOfRange(document, range));
}
