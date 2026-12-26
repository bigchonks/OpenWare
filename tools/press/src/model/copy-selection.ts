import type { PressRange } from "@openware/tool-sdk/headless";
import type { Copied, CopiedPart } from "./copied.ts";
import { hasSeveralRanges } from "./delete-ranges.ts";
import { withoutAnchors } from "./edit-inline.ts";
import { selectedUnit } from "./edit-table.ts";
import { contentOf } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { readPart, withPart } from "./package.ts";
import { paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { lengthOf, paragraphIn, storyAt } from "./places.ts";
import { rebuilt } from "./rebuilt.ts";
import { selectedDocument } from "./selected-document.ts";
import { rangeOf, type Selection } from "./selection.ts";
import { everyChange, settleChanges } from "./settle-changes.ts";
import { selectedText } from "./state.ts";
import { wholeFields } from "./whole-fields.ts";
import { isWholeWords } from "./whole-words.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The marks that belong to the place that text is copied from: of comments, permissions and spelling. */
const LEFT_BEHIND = new Set([
	...["w:commentRangeStart", "w:commentRangeEnd", "w:commentReference"],
	...["w:permStart", "w:permEnd", "w:proofErr", "w:lastRenderedPageBreak"],
]);

/** The ids that files know one paragraph by. */
const PARAGRAPH_IDS = new Set(["w14:paraId", "w14:textId"]);

/** An element without what only the place it was copied from has. */
function portable(element: XmlElement): XmlElement | readonly XmlElement[] {
	if (LEFT_BEHIND.has(element.name)) return [];
	if (element.name !== "w:p" && element.name !== "w:tr") return element;
	const kept = Object.entries(element.attributes).filter(([name]) => !PARAGRAPH_IDS.has(name));
	return { ...element, attributes: Object.fromEntries(kept) };
}

function endsInMark({ paragraph, to, end }: PressRange): boolean {
	return end === 0 && to > paragraph;
}

function withoutObjects(paragraph: XmlElement): XmlElement {
	const content = withoutAnchors(contentOf(paragraph));
	return paragraphWith(paragraph.attributes, propertiesIn(paragraph), content);
}

/** Whether the floating objects of the first and of the last paragraph of selected text stay where they are: those of a paragraph that is selected in part, and of the last one whose mark stays as the text is moved. */
function objectsLeft(document: OpenDocument, range: PressRange, isMoved: boolean) {
	const last = paragraphIn(storyAt(document, range.in), range.to);
	const isWhole = !isMoved && range.end === lengthOf(last);
	return { first: range.start > 0, last: !endsInMark(range) && !isWhole };
}

/** The blocks that are copied, ready to stand anywhere. */
function portableBlocks(
	blocks: readonly XmlElement[],
	left: ReturnType<typeof objectsLeft>,
): XmlElement[] {
	const taken = blocks.map((block, at) => {
		const isLeft = (at === 0 && left.first) || (at === blocks.length - 1 && left.last);
		return isLeft && block.name === "w:p" ? withoutObjects(block) : block;
	});
	return wholeFields(rebuilt(taken, portable));
}

/** What is selected, its tracked changes accepted, as a document of its own. */
function copiedDocument(
	document: OpenDocument,
	selected: Selection,
	isMoved: boolean,
): OpenDocument | undefined {
	const extract = selectedDocument(document, selected);
	if (extract === undefined) return undefined;
	const settled = settleChanges(extract, { ...everyChange(), accept: true });
	const { main } = extract;
	const root = readPart(settled, main);
	const body = findChild(root, "w:body");
	const left =
		selected.kind === "text"
			? objectsLeft(document, rangeOf(selected), isMoved)
			: { first: false, last: false };
	const isSetup = ({ name }: XmlElement) => name === "w:sectPr";
	const blocks = childElements(body).filter((each) => !isSetup(each));
	const setup = childElements(body).filter(isSetup);
	const children = childElements(root).map((each) =>
		each === body ? withChildren(body, [...portableBlocks(blocks, left), ...setup]) : each,
	);
	return openDocument(withPart(settled, main, withChildren(root, children)));
}

function partOf(
	before: OpenDocument,
	document: OpenDocument,
	selected: Selection,
	text: string,
): CopiedPart {
	const plain = { document, endsInMark: true, isWords: false, unit: undefined };
	if (selected.kind === "objects") return { ...plain, kind: "objects" };
	if (selected.kind === "cells") return { ...plain, kind: "cells", unit: selectedUnit(selected) };
	const range = rangeOf(selected);
	const isWords = !hasSeveralRanges(selected) && isWholeWords(before, range, text);
	return { ...plain, kind: "text", endsInMark: endsInMark(range), isWords };
}

/** What is selected as Copy keeps it, or as Cut does with `isMoved`. Undefined where nothing is. */
export function copySelection(
	document: OpenDocument,
	selected: Selection,
	isMoved = false,
): Copied | undefined {
	const copy = copiedDocument(document, selected, isMoved);
	if (copy === undefined) return undefined;
	const text = selectedText(document, selected);
	return { text, part: partOf(document, copy, selected, text) };
}
