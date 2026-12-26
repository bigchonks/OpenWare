import type { PressRange } from "@openware/tool-sdk/headless";
import { anchorPlace } from "./anchor-place.ts";
import { selection } from "./document.ts";
import type { OpenDocument } from "./open-document.ts";
import { type PassagePlace, passagePlace } from "./passages.ts";
import { lengthOf, storyAt } from "./places.ts";
import { rangesOf, type Selection } from "./selection.ts";

/** A stretch of the document between two places. */
export interface Stretch {
	readonly start: PassagePlace;
	readonly end: PassagePlace;
}

function stretchOf(document: OpenDocument, range: PressRange): Stretch {
	const { in: where, paragraph, start, to, end } = range;
	return {
		start: passagePlace(document, { in: where, paragraph, offset: start }),
		end: passagePlace(document, { in: where, paragraph: to, offset: end }),
	};
}

/** All of a text. */
function wholeStory(document: OpenDocument, where: PressRange["in"]): PressRange {
	const { paragraphs } = storyAt(document, where);
	const last = paragraphs.at(-1);
	const end = last === undefined ? 0 : lengthOf(last);
	return { in: where, paragraph: 1, start: 0, to: paragraphs.length, end };
}

/** The selected text, cell by cell where cells are; a cursor is an empty stretch, and objects are none. */
export function selectedStretches(document: OpenDocument, selected: Selection): Stretch[] {
	if (selected.kind === "text") {
		return rangesOf(selected).map((range) => stretchOf(document, range));
	}
	if (selected.kind === "objects") return [];
	return selected.cells.map((cell) => stretchOf(document, wholeStory(document, cell)));
}

/** Where the selection starts and ends: both the cursor's place while nothing is selected. */
export function selectionEdges(document: OpenDocument): Stretch {
	const selected = selection();
	const stretches = selectedStretches(document, selected);
	const [first] = stretches;
	const last = stretches.at(-1);
	if (first !== undefined && last !== undefined) return { start: first.start, end: last.end };
	const anchor = passagePlace(document, anchorPlace(document, selected));
	return { start: anchor, end: anchor };
}
