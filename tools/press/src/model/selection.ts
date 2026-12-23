import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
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
}

/** What is selected: text, or objects by their names. */
export type Selection =
	| TextSelection
	| { readonly kind: "objects"; readonly names: readonly string[] };

export function compareSpots(one: Spot, other: Spot): number {
	return one.paragraph - other.paragraph || one.offset - other.offset;
}

/** A cursor at a place, with nothing selected. */
export function cursorAt({ in: where, paragraph, offset }: PressPlace): TextSelection {
	const spot = { paragraph, offset };
	return { kind: "text", in: where, anchor: spot, head: spot };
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

export function isEmpty({ anchor, head }: TextSelection): boolean {
	return compareSpots(anchor, head) === 0;
}
