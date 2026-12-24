import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { plainProperties, replaceStretch } from "./edit-inline.ts";
import { type Change, replaceRange, typingProperties } from "./edit-text.ts";
import { readElements, readInline } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { paragraphAt, storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** A change that puts elements into a paragraph at an offset. */
export function insertedAt(offset: number, added: readonly XmlElement[]): ParagraphChange {
	return (paragraph) => {
		const own = childElements(paragraph).filter(({ name }) => name === "w:pPr");
		const { spans } = readInline(paragraph);
		const content = replaceStretch(spans, { from: offset, to: offset }, added);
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
	const { in: where, paragraph, start } = range;
	const typed = typingProperties(storyAt(document, where), range);
	const added = make(format === null ? typed : plainProperties(format));
	const emptied = openDocument(replaceRange(document, range, "").pack);
	const block = paragraphAt(emptied, { in: where, paragraph, offset: start });
	const offset = start + readElements(added).text.length;
	return {
		pack: changeParagraphs(emptied, new Map([[block, insertedAt(start, added)]])),
		selection: cursorAt({ in: where, paragraph, offset }),
	};
}
