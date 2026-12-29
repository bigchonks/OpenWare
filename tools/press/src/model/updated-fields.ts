import { withClock } from "./date-fields.ts";
import { updateContents } from "./edit-contents.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { Selection } from "./selection.ts";

/** A document and what is selected in it once its dates, its times and its tables of contents are updated. The document itself stays as it is. */
export function withFieldsUpdated(
	before: OpenDocument,
	selected: Selection,
): { readonly document: OpenDocument; readonly selected: Selection } {
	const clocked = withClock(before, new Date());
	const document = clocked === before.pack ? before : openDocument(clocked);
	const everyTable = { isWhole: true, isChosen: () => true };
	const { pack, selection } = updateContents(document, selected, everyTable);
	return {
		document: pack === document.pack ? document : openDocument(pack),
		selected: selection,
	};
}
