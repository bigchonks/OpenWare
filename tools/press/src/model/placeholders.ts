import type { PressRange } from "@openware/tool-sdk/headless";
import { readInline, spansWithin } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt } from "./places.ts";
import { isEmpty, type TextSelection } from "./selection.ts";
import { findChild } from "./xml.ts";

/** The placeholder that the cursor is in, all of which typing takes the place of. */
export function placeholderAt(
	document: OpenDocument,
	selected: TextSelection,
): PressRange | undefined {
	if (!isEmpty(selected)) return undefined;
	const { in: where, head } = selected;
	const { paragraph, offset } = head;
	const { spans } = readInline(paragraphAt(document, { in: where, ...head }).element);
	const holder = spansWithin(spans).find(
		({ element, start, end }) =>
			start <= offset &&
			offset <= end &&
			start < end &&
			findChild(element, "w:sdtPr/w:showingPlcHdr") !== undefined,
	);
	if (holder === undefined) return undefined;
	return { in: where, paragraph, start: holder.start, to: paragraph, end: holder.end };
}
