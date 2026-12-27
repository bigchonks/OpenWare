import type { PressPlace, PressSpellingError } from "@openware/tool-sdk/headless";
import { anchorPlace } from "./anchor-place.ts";
import { currentDocument, select, selection } from "./document.ts";
import { readInline } from "./inline.ts";
import { cursorPlace, endsOf, isEmpty } from "./selection.ts";
import { sidePane } from "./side-pane.ts";
import { errorAt, errorFrom, misspelling, type SpellingError } from "./spelling.ts";

/** Where the selection starts and ends: both the cursor's place while nothing is selected. */
export function selectionEnds(): { start: PressPlace; end: PressPlace } {
	const selected = selection();
	if (selected.kind !== "text") {
		const place = cursorPlace(selected) ?? anchorPlace(currentDocument(), selected);
		return { start: place, end: place };
	}
	return endsOf(selected);
}

/** The error at the cursor, or the one that is selected with no more than spaces after it. */
export function selectedError(): SpellingError | undefined {
	const selected = selection();
	if (selected.kind !== "text") return undefined;
	const { start, end } = selectionEnds();
	const error = errorAt(start);
	if (error === undefined || isEmpty(selected)) return error;
	const { text } = readInline(error.paragraph.element);
	const isWithin = start.paragraph === end.paragraph && start.offset < error.end;
	return isWithin && text.slice(error.end, end.offset).trim() === "" ? error : undefined;
}

export function describeError(error: SpellingError): PressSpellingError {
	return { ...misspelling(error), suggestions: error.suggestions() };
}

/** Selects an error and describes it, or tells with null that none is left. */
export function selectError(error: SpellingError | undefined): PressSpellingError | null {
	if (error === undefined) return null;
	const { paragraph, start, end } = error;
	select({
		kind: "text",
		in: paragraph.story.where,
		anchor: { paragraph: paragraph.number, offset: start },
		head: { paragraph: paragraph.number, offset: end },
	});
	return describeError(error);
}

/** Goes on to the next error while the Spelling pane is open. */
export function goOnChecking(): void {
	if (sidePane() === "spelling") selectError(errorFrom(selectionEnds().end, false));
}
