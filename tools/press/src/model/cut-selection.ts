import type { Copied } from "./copied.ts";
import { objectsDeleted } from "./delete-objects.ts";
import { hasSeveralRanges, rangesDeleted } from "./delete-ranges.ts";
import { emptyCells } from "./edit-cells.ts";
import { wholeCellsDeleted } from "./edit-table.ts";
import { type Change, replaceRange } from "./edit-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { option } from "./options.ts";
import { rangeOf, type Selection, type TextSelection } from "./selection.ts";
import { withLeftSpace } from "./whole-words.ts";

/** Takes copied text out of a document, with a space that it would leave astray where it is made of whole words. */
export function cutText(
	document: OpenDocument,
	selected: TextSelection,
	{ part }: Copied,
): ReturnType<typeof replaceRange> {
	const range = rangeOf(selected);
	const isSpaced = part?.isWords && option("smartCutPaste");
	return replaceRange(document, isSpaced ? withLeftSpace(document, range) : range, "");
}

/** Takes what was copied out of a document: rows, columns and tables whole, and of other cells their text. */
export function cutSelection(
	document: OpenDocument,
	selected: Selection,
	copy: Copied,
): Change | undefined {
	if (selected.kind === "objects") return objectsDeleted(document, selected.names);
	if (selected.kind === "text") {
		return hasSeveralRanges(selected)
			? rangesDeleted(document, selected)
			: cutText(document, selected, copy);
	}
	return (
		wholeCellsDeleted(selected) ?? {
			pack: emptyCells(document, selected.cells),
			selection: selected,
		}
	);
}
