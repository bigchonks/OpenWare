import { type Change, isDeletedRange } from "./edit-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { replaceRanges } from "./replace-ranges.ts";
import { cursorAt, rangeOf, rangesOf, type TextSelection } from "./selection.ts";

/** Whether several ranges are selected at once. */
export function hasSeveralRanges({ others = [] }: TextSelection): boolean {
	return others.length > 0;
}

/** Deletes all the ranges that are selected, with the cursor where the first one was. */
export function rangesDeleted(document: OpenDocument, selected: TextSelection): Change {
	const ranges = rangesOf(selected);
	const [{ in: where, paragraph, start } = rangeOf(selected)] = ranges;
	const deleted = ranges
		.filter((range) => !isDeletedRange(document, range))
		.map((range) => ({ range, text: "" }));
	return {
		pack: replaceRanges(document, deleted),
		selection: cursorAt({ in: where, paragraph, offset: start }),
	};
}
