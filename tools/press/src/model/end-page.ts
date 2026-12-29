import type { PressRange } from "@openware/tool-sdk/headless";
import { typingFormat } from "./document.ts";
import { textRuns } from "./edit-inline.ts";
import { type Change, replaceRange } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { isCell } from "./places.ts";
import { splitTable } from "./split-table.ts";

/** Ends a page or a column in place of a range, or in a table above the row it is in, and tells the number of the paragraph that the break is in. */
export function endPage(
	document: OpenDocument,
	range: PressRange,
	code: string,
): Change & { readonly paragraph: number } {
	if (!isCell(range.in)) {
		const change = replaceRange(document, range, `${code}\n`, typingFormat());
		return { ...change, paragraph: change.caret.paragraph - 1 };
	}
	const { pack } = replaceRange(document, range, "");
	const place = { in: range.in, paragraph: range.paragraph, offset: range.start };
	return splitTable(openDocument(pack), place, textRuns(code, undefined));
}
