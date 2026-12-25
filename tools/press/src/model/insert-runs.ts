import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { plainProperties, replaceStretch } from "./edit-inline.ts";
import { type Change, replaceRange, typingProperties } from "./edit-text.ts";
import { readElements, readInline } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { paragraphAt, storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { insertTracked } from "./tracked-inline.ts";
import { currentStamp } from "./tracking.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** A change that puts elements into a paragraph at an offset. */
export function insertedAt(offset: number, added: readonly XmlElement[]): ParagraphChange {
	return (paragraph) => {
		const own = childElements(paragraph).filter(({ name }) => name === "w:pPr");
		const { spans } = readInline(paragraph);
		const stamp = currentStamp();
		const content =
			stamp === undefined
				? replaceStretch(spans, { from: offset, to: offset }, added)
				: insertTracked(spans, offset, added, stamp);
		return withChildren(paragraph, [...own, ...content]);
	};
}

/** Puts elements in place of a range, with the cursor after them. `make` is given the w:rPr of text typed there: that of `format`, or else of the text beside it. */
export function replaceWithRuns(
	document: OpenDocument,
	range: PressRange,
	format: XmlElement | null,
	make: (look: XmlElement | undefined) => readonly XmlElement[],
): Change {
	const typed = typingProperties(storyAt(document, range.in), range);
	const added = make(format === null ? typed : plainProperties(format));
	const { pack, caret } = replaceRange(document, range, "");
	const emptied = openDocument(pack);
	const block = paragraphAt(emptied, caret);
	const offset = caret.offset + readElements(added).text.length;
	return {
		pack: changeParagraphs(emptied, new Map([[block, insertedAt(caret.offset, added)]])),
		selection: cursorAt({ ...caret, offset }),
	};
}
