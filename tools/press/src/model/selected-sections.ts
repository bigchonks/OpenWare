import { currentDocument, selection } from "./document.ts";
import { holdsObject } from "./drawing.ts";
import type { OpenDocument, OpenSection } from "./open-document.ts";
import { isCell, storyAt, type Where } from "./places.ts";
import { rangeOf, type Selection } from "./selection.ts";

/** The place, from 0, of the section that a paragraph of a text is in, or undefined in a text box or a note. */
function sectionOf(document: OpenDocument, where: Where, paragraph: number): number | undefined {
	if (where === null) return document.sections.findIndex(({ last }) => last >= paragraph);
	if (isCell(where)) {
		const around = where.in ?? null;
		const { blocks, tables } = storyAt(document, around);
		const table = tables[where.table - 1];
		const before = blocks.slice(0, table && blocks.indexOf(table));
		const number = before.filter(({ kind }) => kind === "paragraph").length + 1;
		return sectionOf(document, around, number);
	}
	return "section" in where ? where.section - 1 : undefined;
}

/** The places of the sections that a selection starts in, runs through or ends in. */
function touchedPlaces(document: OpenDocument, selected: Selection): Set<number | undefined> {
	if (selected.kind === "objects") {
		const { names } = selected;
		const chosen = document.drawings.filter(({ drawing }) =>
			names.some((name) => holdsObject(drawing, name)),
		);
		return new Set(
			chosen.map(({ paragraph }) => sectionOf(document, paragraph.story.where, paragraph.number)),
		);
	}
	if (selected.kind === "cells") return new Set([sectionOf(document, selected.head, 1)]);
	const { in: where, paragraph, to } = rangeOf(selected);
	const first = sectionOf(document, where, paragraph);
	const last = sectionOf(document, where, to);
	if (first === undefined || last === undefined) return new Set();
	return new Set(Array.from({ length: last - first + 1 }, (_, index) => first + index));
}

/**
 * The sections that the selection touches: the cursor's, a selected object's or that of the header
 * being edited. None while the cursor is in a text box or a note.
 */
export function selectedSections(): OpenSection[] {
	return sectionsTouched(currentDocument(), selection());
}

/** The sections of a document that a selection in it touches. */
export function sectionsTouched(document: OpenDocument, selected: Selection): OpenSection[] {
	const places = touchedPlaces(document, selected);
	return document.sections.filter((_, place) => places.has(place));
}
