import type { PressCellIn, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import type { Where } from "./places.ts";

/** A place in a text that both ends of a selection share. */
export interface Spot {
	readonly paragraph: number;
	readonly offset: number;
}

/** Text from where its selection started to where the cursor is, both one place for a cursor alone. */
export interface TextSelection {
	readonly kind: "text";
	readonly in: Where;
	readonly anchor: Spot;
	readonly head: Spot;
	/** How far from the page's left edge moves up and down keep the cursor. */
	readonly goal?: number;
	/** The other ranges that are selected with it, all before it in reading order, as Find In selects every match. */
	readonly others?: readonly PressRange[];
}

/** Whole cells of one table. */
export interface CellSelection {
	readonly kind: "cells";
	/** The places of the cells, row by row: one at least, without those that go on one merged down. */
	readonly cells: readonly PressCellIn[];
	/** The cell the selection started in, and the one it ended in, where the cursor is. */
	readonly anchor: PressCellIn;
	readonly head: PressCellIn;
}

/** What is selected: text, cells of a table, or objects by their names. */
export type Selection =
	| TextSelection
	| CellSelection
	| { readonly kind: "objects"; readonly names: readonly string[] };

export function compareSpots(one: Spot, other: Spot): number {
	return one.paragraph - other.paragraph || one.offset - other.offset;
}

/** A cursor at a place, with nothing selected. */
export function cursorAt({ in: where, paragraph, offset }: PressPlace): TextSelection {
	const spot = { paragraph, offset };
	return { kind: "text", in: where, anchor: spot, head: spot };
}

/** Where the cursor is: at the start of the last cell while cells are selected, and nowhere while objects are. */
export function cursorPlace(selected: Selection): PressPlace | undefined {
	if (selected.kind === "objects") return undefined;
	if (selected.kind === "cells") return { in: selected.head, paragraph: 1, offset: 0 };
	return { in: selected.in, ...selected.head };
}

/** The selected text, its start and end in the order of the text. */
export function rangeOf({ in: where, anchor, head }: TextSelection): PressRange {
	const [from, to] = compareSpots(anchor, head) <= 0 ? [anchor, head] : [head, anchor];
	return {
		in: where,
		paragraph: from.paragraph,
		start: from.offset,
		to: to.paragraph,
		end: to.offset,
	};
}

/** All the ranges of selected text, in reading order. */
export function rangesOf(selected: TextSelection): readonly PressRange[] {
	return [...(selected.others ?? []), rangeOf(selected)];
}

/** Several ranges as one selection, given in reading order, with the cursor at the end of the last one. */
export function selectionOfAll(ranges: readonly PressRange[]): TextSelection | undefined {
	const last = ranges.at(-1);
	return last && { ...selectionOf(last), others: ranges.slice(0, -1) };
}

/** The places that selected text starts and ends at, in the order of the text. */
export function endsOf(selected: TextSelection): { start: PressPlace; end: PressPlace } {
	const { in: where, paragraph, start, to, end } = rangeOf(selected);
	return {
		start: { in: where, paragraph, offset: start },
		end: { in: where, paragraph: to, offset: end },
	};
}

export function isEmpty({ anchor, head }: TextSelection): boolean {
	return compareSpots(anchor, head) === 0;
}

/** The text of a range as a selection, with the cursor at its end. */
export function selectionOf({ in: where, paragraph, start, to, end }: PressRange): TextSelection {
	return {
		kind: "text",
		in: where,
		anchor: { paragraph, offset: start },
		head: { paragraph: to, offset: end },
	};
}
