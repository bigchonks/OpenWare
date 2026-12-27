import type { PressObjectKind, PressRange } from "@openware/tool-sdk/headless";
import { currentDocument, isReadOnly, selection, typingFormat } from "./document.ts";
import { holdsObject } from "./drawing.ts";
import { type Change, replaceRange } from "./edit-text.ts";
import { isCell, isInBody } from "./places.ts";
import { cursorAt, rangeOf } from "./selection.ts";
import { splitTable } from "./split-table.ts";

/** The objects that a break goes before while they are selected; the others leave it no place. */
const BEFORE_KINDS: readonly PressObjectKind[] = ["picture", "chart", "equation"];

/** The text that a break takes the place of, empty at a cursor and before a selected object, or undefined where none can go. */
export function breakRange(): PressRange | undefined {
	const selected = selection();
	if (selected.kind === "text") return rangeOf(selected);
	if (selected.kind === "cells") {
		return rangeOf(cursorAt({ in: selected.anchor, paragraph: 1, offset: 0 }));
	}
	const [name] = selected.names;
	const found = currentDocument().drawings.find(({ drawing }) => holdsObject(drawing, name));
	if (found === undefined || !BEFORE_KINDS.includes(found.drawing.kind)) return undefined;
	const { paragraph, offset } = found;
	const { number } = paragraph;
	return { in: paragraph.story.where, paragraph: number, start: offset, to: number, end: offset };
}

/** Whether no break can go where the selection is: while Viewing, and outside the body. */
export function hasNoBreakPlace(): boolean {
	const range = breakRange();
	return isReadOnly() || range === undefined || !isInBody(range.in);
}

/** Splits the paragraph at the start of a range, or the table around it, and tells the number of the paragraph before the split. */
export function splitText(range: PressRange): Change & { readonly paragraph: number } {
	const document = currentDocument();
	const { paragraph, start } = range;
	if (isCell(range.in)) {
		return splitTable(document, { in: range.in, paragraph, offset: start }, []);
	}
	const place = { ...range, to: paragraph, end: start };
	return { ...replaceRange(document, place, "\n", typingFormat()), paragraph };
}
