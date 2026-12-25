import type { PressRange } from "@openware/tool-sdk/headless";
import { changeParagraphs, type ParagraphChange } from "./change-paragraphs.ts";
import { plainProperties, replaceStretch } from "./edit-inline.ts";
import { type Change, replaceRange, typingProperties } from "./edit-text.ts";
import { readElements, readInline, type Span } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { paragraphAt, storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { insertTracked } from "./tracked-inline.ts";
import { currentStamp } from "./tracking.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** What inserting makes of what stands in a paragraph. */
type Insertion = (spans: readonly Span[]) => readonly XmlElement[];

function changeContent(paragraph: XmlElement, insert: Insertion): XmlElement {
	const own = childElements(paragraph).filter(({ name }) => name === "w:pPr");
	return withChildren(paragraph, [...own, ...insert(readInline(paragraph).spans)]);
}

/** A change that puts elements into a paragraph at an offset, tracked by nothing. */
export function putAt(offset: number, added: readonly XmlElement[]): ParagraphChange {
	const place = { from: offset, to: offset };
	return (paragraph) => changeContent(paragraph, (spans) => replaceStretch(spans, place, added));
}

/** A change that puts elements into a paragraph at an offset, as an insertion while changes are tracked. */
export function insertedAt(offset: number, added: readonly XmlElement[]): ParagraphChange {
	const stamp = currentStamp();
	if (stamp === undefined) return putAt(offset, added);
	return (paragraph) =>
		changeContent(paragraph, (spans) => insertTracked(spans, offset, added, stamp));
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
