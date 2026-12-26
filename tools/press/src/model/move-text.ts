import type { PressPlace } from "@openware/tool-sdk/headless";
import { withHeaderAt } from "./blank-headers.ts";
import { withoutEmptied } from "./bookmarks.ts";
import { changeParagraphs } from "./change-paragraphs.ts";
import { copySelection } from "./copy-selection.ts";
import { cutText } from "./cut-selection.ts";
import type { Change } from "./edit-text.ts";
import { readInline, spansWithin } from "./inline.ts";
import { putAt } from "./insert-runs.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { placeCopy } from "./paste.ts";
import { paragraphAt, sameWhere } from "./places.ts";
import { compareSpots, endsOf, type TextSelection } from "./selection.ts";
import { type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import { contains, withoutElement } from "./without-element.ts";
import { element, type XmlElement } from "./xml.ts";

/** Whether a place is inside selected text, or with `atEdges` at its start or end. */
export function isInside(selected: TextSelection, place: PressPlace, atEdges: boolean): boolean {
	const { start, end } = endsOf(selected);
	if (!sameWhere(selected.in, place.in)) return false;
	const [after, before] = [compareSpots(place, start), compareSpots(end, place)];
	return atEdges ? after >= 0 && before >= 0 : after > 0 && before > 0;
}

/** The paragraph that holds an element, wherever in the document's texts it is now. */
function paragraphWithMark(
	{ stories }: OpenDocument,
	mark: XmlElement,
): ParagraphBlock | undefined {
	return stories.flatMap(paragraphsWithin).find(({ element: own }) => contains(own, mark));
}

/** The document without the element that marks a place, and that place. Undefined where the mark is gone. */
function markLifted(document: OpenDocument, mark: XmlElement) {
	const paragraph = paragraphWithMark(document, mark);
	if (paragraph === undefined) return undefined;
	const { story, number, element: own } = paragraph;
	const { spans } = readInline(own);
	const offset = spansWithin(spans).find((span) => span.element === mark)?.start ?? 0;
	const lift = (each: XmlElement) => withoutElement(each, mark) ?? each;
	return {
		document: openDocument(changeParagraphs(document, new Map([[paragraph, lift]]))),
		place: { in: story.where, paragraph: number, offset },
	};
}

/** Cuts the selected text, and tells where a place is then. */
function cutAround(
	document: OpenDocument,
	selected: TextSelection,
	place: PressPlace,
	copy: NonNullable<ReturnType<typeof copySelection>>,
) {
	// A mark at the place stays there while the text around it goes, whatever numbers the paragraphs then have.
	const mark = element("w:bookmarkStart");
	const block = paragraphAt(document, place);
	const marked = changeParagraphs(document, new Map([[block, putAt(place.offset, [mark])]]));
	const { pack } = cutText(openDocument(marked), selected, copy);
	// A bookmark on text that is cut goes with it, so that its name is free where the text is put.
	return markLifted(openDocument(withoutEmptied(document, pack)), mark);
}

/** Moves or copies the selected text to a place, and selects it there. Undefined where it stays as it is. */
export function textMoved(
	before: OpenDocument,
	selected: TextSelection,
	place: PressPlace,
	isCopy: boolean,
): Change | undefined {
	if (isInside(selected, place, !isCopy)) return undefined;
	const document = withHeaderAt(before, place.in);
	const copy = copySelection(document, selected, !isCopy);
	if (copy === undefined) return undefined;
	const target = isCopy ? { document, place } : cutAround(document, selected, place, copy);
	if (target === undefined) return undefined;
	const { pack, start, end } = placeCopy(target, copy);
	return { pack, selection: { kind: "text", in: end.in, anchor: start, head: end } };
}
