import type { PressPlace } from "@openware/tool-sdk/headless";
import { wordAround } from "./boundaries.ts";
import { commentsOn, threadOfText } from "./commented-text.ts";
import type { CommentThread } from "./comments.ts";
import { holdsObject } from "./drawing.ts";
import type { CommentTarget } from "./edit-comments.ts";
import { readInline } from "./inline.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { comparePassagePlaces, type PassagePlace, passagePlace } from "./passages.ts";
import { paragraphAt, storyAt, wholeRange } from "./places.ts";
import { selectedThread } from "./selected-thread.ts";
import {
	type CellSelection,
	cursorPlace,
	endsOf,
	isEmpty,
	type Selection,
	type TextSelection,
} from "./selection.ts";
import { selectedParts } from "./text-parts.ts";

/** The first object that is selected, the outermost one where it is inside others. */
function selectedDrawing(
	{ drawings }: OpenDocument,
	names: readonly string[],
): AnchoredDrawing | undefined {
	return drawings.find(({ drawing }) => names.some((name) => holdsObject(drawing, name)));
}

/** The word at a cursor without the spaces after it, or the cursor's place where there is none. */
function wordAt(document: OpenDocument, { in: where, head }: TextSelection): CommentTarget {
	const { text } = readInline(paragraphAt(document, { in: where, ...head }).element);
	const [start, end] = wordAround(text, head.offset);
	const word = text.slice(start, end).trimEnd();
	const at = (offset: number): PressPlace => ({ in: where, paragraph: head.paragraph, offset });
	if (word === "") return { start: at(head.offset), end: at(head.offset) };
	return { start: at(start), end: at(start + word.length) };
}

function textOfCells(document: OpenDocument, { cells, head }: CellSelection): CommentTarget {
	const last = wholeRange(storyAt(document, cells.at(-1) ?? head));
	return {
		start: { in: cells[0] ?? head, paragraph: 1, offset: 0 },
		end: { in: last.in, paragraph: last.to, offset: last.end },
	};
}

/** What a comment made on a selection goes on: the text or object, or at a cursor the word there. */
export function commentTarget(
	document: OpenDocument,
	selected: Selection,
): CommentTarget | undefined {
	if (selected.kind === "objects") return selectedDrawing(document, selected.names);
	if (selected.kind === "cells") return textOfCells(document, selected);
	if (isEmpty(selected)) return wordAt(document, selected);
	return endsOf(selected);
}

/** Where the text or the object that a comment goes on starts. */
export function targetStart(target: CommentTarget): PressPlace {
	if (!("drawing" in target)) return target.start;
	const { paragraph, offset } = target;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}

/** The thread on the text at a place, the last to start where several are. */
function threadAt(document: OpenDocument, place: PressPlace): CommentThread | undefined {
	const { offset } = place;
	return commentsOn(document, paragraphAt(document, place)).findLast(
		({ start, end }) => start <= offset && offset <= end,
	)?.thread;
}

/** The first thread on text that is selected. */
function threadWithin(document: OpenDocument, selected: Selection): CommentThread | undefined {
	return selectedParts(document, selected).flatMap(({ paragraph, from, to }) =>
		commentsOn(document, paragraph).filter(({ start, end }) => start <= to && from <= end),
	)[0]?.thread;
}

/** The thread that is selected, or whose text the cursor is in, or that is on what is selected or at the cursor. */
export function threadHere(document: OpenDocument, selected: Selection): CommentThread | undefined {
	const chosen = selectedThread(document);
	if (chosen !== undefined) return chosen;
	if (selected.kind === "objects") {
		const name = selectedDrawing(document, selected.names)?.drawing.name;
		return document.comments.find(({ object }) => object !== null && object === name);
	}
	if (selected.kind === "cells") return threadWithin(document, selected);
	const own = threadOfText(document, selected.in);
	if (own !== undefined) return own;
	if (!isEmpty(selected)) return threadWithin(document, selected);
	return threadAt(document, { in: selected.in, ...selected.head });
}

/** Where a selection starts, or its cursor is, among all the texts of a document. */
function selectionPlace(document: OpenDocument, selected: Selection): PassagePlace {
	const drawing = selected.kind === "objects" && selectedDrawing(document, selected.names);
	const place = drawing ? targetStart(drawing) : cursorPlace(selected);
	return place === undefined ? { passage: 0, offset: 0 } : passagePlace(document, place);
}

/** The thread after the selected one or the cursor, or the one before, going on from the other end of the document. */
export function threadBeside(
	document: OpenDocument,
	selected: Selection,
	step: 1 | -1,
): CommentThread | undefined {
	const { comments } = document;
	const where = selected.kind === "text" ? selected.in : null;
	const current = selectedThread(document) ?? threadOfText(document, where);
	if (current !== undefined) return comments.at((current.number - 1 + step) % comments.length);
	const here = selectionPlace(document, selected);
	const fromHere = ({ start }: CommentThread) =>
		comparePassagePlaces(passagePlace(document, start), here);
	if (step > 0) return comments.find((thread) => fromHere(thread) >= 0) ?? comments[0];
	return comments.findLast((thread) => fromHere(thread) < 0) ?? comments.at(-1);
}
