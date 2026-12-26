import type { PressPlace } from "@openware/tool-sdk/headless";
import { select } from "./document.ts";
import { sameWhere } from "./places.ts";
import { cursorAt, selectionOf } from "./selection.ts";

/** Selects a stretch of text, or puts the cursor at its start where it has no end in the same text. */
export function selectStretch({ start, end }: { start: PressPlace; end?: PressPlace }): void {
	if (end === undefined || !sameWhere(start.in, end.in)) {
		select(cursorAt(start));
		return;
	}
	const { in: where, paragraph } = start;
	const range = { paragraph, start: start.offset, to: end.paragraph, end: end.offset };
	select(selectionOf({ in: where, ...range }));
}
