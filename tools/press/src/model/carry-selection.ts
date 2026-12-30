import type { PressCellIn, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { carryCursor } from "./carry-places.ts";
import { carryName, carryWhere } from "./carry-where.ts";
import { holdsObject } from "./drawing.ts";
import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { isCell, sameWhere, storyAt, type Where } from "./places.ts";
import {
	type CellSelection,
	cursorAt,
	type Selection,
	type Spot,
	type TextSelection,
} from "./selection.ts";
import type { Story } from "./stories.ts";

function textsOf({ paragraphs }: Story) {
	return paragraphs.map(({ element }) => ({ element, text: readInline(element).text }));
}

/** Where a spot of a text is once the text changed: as near as can be where it stood in what changed. */
function carriedSpot(spot: Spot, before: Story, after: Story): Spot {
	const place = { at: spot.paragraph - 1, offset: spot.offset };
	const { at, offset } = carryCursor(place, textsOf(before), textsOf(after));
	return { paragraph: at + 1, offset };
}

/** The place where a text that a change took away stood: after its table, or where its object was anchored. */
function placeAround(before: OpenDocument, where: Where): PressPlace {
	const start = { in: null, paragraph: 1, offset: 0 };
	if (where === null) return start;
	if (isCell(where)) {
		const { blocks, tables, paragraphs } = storyAt(before, where.in ?? null);
		const table = tables[where.table - 1];
		const after = table === undefined ? blocks : blocks.slice(blocks.indexOf(table));
		const next = after.find((block) => block.kind === "paragraph");
		return { in: where.in ?? null, paragraph: next?.number ?? paragraphs.length, offset: 0 };
	}
	return "object" in where ? anchorPlace(before, where.object) : start;
}

/** The place in the text that an object is anchored at. */
function anchorPlace({ drawings }: OpenDocument, name: string): PressPlace {
	const anchored = drawings.find(({ drawing }) => holdsObject(drawing, name));
	if (anchored === undefined) return { in: null, paragraph: 1, offset: 0 };
	const { paragraph, offset } = anchored;
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}

/** Where a place is once the document changed, or where its text stood where that is gone. */
export function carryPlace(
	before: OpenDocument,
	after: OpenDocument,
	place: PressPlace,
): PressPlace {
	const where = carryWhere(before, after, place.in);
	if (where === undefined) return carryPlace(before, after, placeAround(before, place.in));
	const spot = carriedSpot(place, storyAt(before, place.in), storyAt(after, where));
	return { in: where, ...spot };
}

/** A range of a text once the document changed. */
function carriedRange(before: OpenDocument, after: OpenDocument, range: PressRange): PressRange {
	const { in: where, paragraph, start, to, end } = range;
	const from = carryPlace(before, after, { in: where, paragraph, offset: start });
	const last = carryPlace(before, after, { in: where, paragraph: to, offset: end });
	return {
		in: from.in,
		...{ paragraph: from.paragraph, start: from.offset },
		...{ to: last.paragraph, end: last.offset },
	};
}

function isSameSpot(one: Spot, other: Spot): boolean {
	return one.paragraph === other.paragraph && one.offset === other.offset;
}

function carriedText(
	before: OpenDocument,
	after: OpenDocument,
	selected: TextSelection,
): TextSelection {
	const { in: where, anchor, head } = selected;
	const from = carryPlace(before, after, { in: where, ...anchor });
	const to = carryPlace(before, after, { in: where, ...head });
	const carried = {
		...selected,
		in: to.in,
		anchor: { paragraph: from.paragraph, offset: from.offset },
		head: { paragraph: to.paragraph, offset: to.offset },
	};
	const others = selected.others?.map((range) => carriedRange(before, after, range));
	if (others !== undefined && others.length > 0) return { ...carried, others };
	const isAsBefore =
		sameWhere(where, to.in) && isSameSpot(anchor, carried.anchor) && isSameSpot(head, carried.head);
	return isAsBefore ? selected : carried;
}

function carriedCells(
	before: OpenDocument,
	after: OpenDocument,
	selected: CellSelection,
): Selection {
	const carry = (cell: PressCellIn) => {
		const where = carryWhere(before, after, cell);
		return where !== undefined && isCell(where) ? where : undefined;
	};
	const cells = selected.cells.flatMap((cell) => carry(cell) ?? []);
	const [first, last] = [cells[0], cells.at(-1)];
	if (first === undefined || last === undefined) {
		return cursorAt(carryPlace(before, after, placeAround(before, selected.head)));
	}
	const isAsBefore =
		cells.length === selected.cells.length &&
		cells.every((cell, at) => sameWhere(cell, selected.cells[at]));
	if (isAsBefore) return selected;
	const [anchor, head] = [carry(selected.anchor) ?? first, carry(selected.head) ?? last];
	return { ...selected, cells, anchor, head };
}

function carriedObjects(
	before: OpenDocument,
	after: OpenDocument,
	selected: Extract<Selection, { kind: "objects" }>,
): Selection {
	const names = selected.names.flatMap((name) => carryName(before, after, name) ?? []);
	const [lost] = selected.names;
	if (names.length === 0 && lost !== undefined) {
		return cursorAt(carryPlace(before, after, anchorPlace(before, lost)));
	}
	const isAsBefore =
		names.length === selected.names.length &&
		names.every((name, at) => name === selected.names[at]);
	return isAsBefore ? selected : { ...selected, names };
}

/** What is selected once a change beside it is made: the same text, cells or objects, or a cursor near where they were. */
export function carrySelection(
	before: OpenDocument,
	after: OpenDocument,
	selected: Selection,
): Selection {
	if (selected.kind === "objects") return carriedObjects(before, after, selected);
	if (selected.kind === "cells") return carriedCells(before, after, selected);
	return carriedText(before, after, selected);
}
