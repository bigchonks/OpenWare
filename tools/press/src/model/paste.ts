import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { withHeaderAt } from "./blank-headers.ts";
import { bookmarkNamed } from "./bookmarks.ts";
import { bringContent } from "./bring-content.ts";
import { threadOfText } from "./commented-text.ts";
import type { Copied, CopiedPart } from "./copied.ts";
import { objectsDeleted } from "./delete-objects.ts";
import { emptyCells, replaceCells } from "./edit-cells.ts";
import { cleanText, textRuns } from "./edit-inline.ts";
import { linkRange } from "./edit-links.ts";
import { replaceRange, typingProperties } from "./edit-text.ts";
import { contentOf } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, readPart } from "./package.ts";
import { NO_PROPERTIES, paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { endOfCell, pasteIntoTable } from "./paste-cells.ts";
import { type Placed, placeBlocks } from "./place-blocks.ts";
import { placeholderAt } from "./placeholders.ts";
import { storyAt } from "./places.ts";
import { cursorAt, cursorPlace, isEmpty, rangeOf, type Selection } from "./selection.ts";
import { selectedText } from "./state.ts";
import { spacesAround } from "./whole-words.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** A link to a place in this document, as Copy Link to Location writes it. */
const COPIED_PLACE = /^#(_Link\d{9})$/;

/** The most characters of the text at a place that a link pasted to it shows. */
const LONGEST_LINK_TEXT = 60;

/** A document without what was selected in it, and where the cursor is then. */
interface Cleared {
	readonly document: OpenDocument;
	readonly place: PressPlace;
}

function emptyRange({ in: where, paragraph, offset }: PressPlace): PressRange {
	return { in: where, paragraph, start: offset, to: paragraph, end: offset };
}

/** Takes away what is selected, or the placeholder that the cursor is in. */
function cleared(document: OpenDocument, selected: Selection): Cleared | undefined {
	if (selected.kind === "cells") {
		const [first = selected.head] = selected.cells;
		const emptied = openDocument(emptyCells(document, selected.cells));
		return { document: emptied, place: endOfCell(emptied, first) };
	}
	if (selected.kind === "objects") {
		const change = objectsDeleted(document, selected.names);
		const place = change && cursorPlace(change.selection);
		return place && { document: openDocument(change.pack), place };
	}
	const placeholder = placeholderAt(document, selected);
	if (placeholder === undefined && isEmpty(selected)) {
		return { document, place: { in: selected.in, ...selected.head } };
	}
	const { pack, caret } = replaceRange(document, placeholder ?? rangeOf(selected), "");
	return { document: openDocument(pack), place: caret };
}

/** The copied blocks: objects in one paragraph, and cells without the paragraph after their table. */
function blocksOf({ kind, document: { pack, main } }: CopiedPart): XmlElement[] {
	const body = findChild(readPart(pack, main), "w:body");
	const blocks = childElements(body).filter(({ name }) => name !== "w:sectPr");
	if (kind === "cells") return blocks.slice(0, 1);
	if (kind === "text") return blocks;
	return [paragraphWith({}, NO_PROPERTIES, blocks.flatMap(contentOf))];
}

/** Blocks with a space before and after their text where it would touch the words beside it. */
function withSpaces(
	blocks: readonly XmlElement[],
	{ before, after }: ReturnType<typeof spacesAround>,
	look: XmlElement | undefined,
): XmlElement[] {
	const last = blocks.length - 1;
	return blocks.map((block, at) => {
		const leading = before && at === 0 ? textRuns(" ", look) : [];
		const trailing = after && at === last ? textRuns(" ", look) : [];
		if (block.name !== "w:p" || leading.length + trailing.length === 0) return block;
		const content = [...leading, ...contentOf(block), ...trailing];
		return paragraphWith(block.attributes, propertiesIn(block), content);
	});
}

/** Puts text that has no formatting of its own at a place, each of its lines a paragraph. */
function placeText({ document, place }: Cleared, text: string, format: XmlElement | null): Placed {
	const { pack, caret } = replaceRange(document, emptyRange(place), text, format);
	return { pack, start: place, end: caret };
}

/** Puts what was copied with its formatting at a place. */
function placePart({ document, place }: Cleared, part: CopiedPart, text: string): Placed {
	const story = storyAt(document, place.in);
	const { pack, elements } = bringContent(document, story, part.document, blocksOf(part));
	const ready = openDocument(pack);
	const [table] = elements;
	const inTable = part.kind === "cells" && table && pasteIntoTable(ready, place, part, table);
	if (inTable) return { ...inTable, start: place };
	const none = { before: false, after: false };
	const spaces = part.isWords ? spacesAround(ready, place, { first: text, last: text }) : none;
	const look = typingProperties(story, emptyRange(place));
	const blocks = withSpaces(elements, spaces, look);
	const { endsInMark } = part;
	const { pack: placed, start, end } = placeBlocks(ready, place, { blocks, endsInMark });
	return {
		pack: placed,
		start: { ...start, offset: start.offset + Number(spaces.before) },
		end: { ...end, offset: end.offset - Number(spaces.after) },
	};
}

/** Puts a copy at a place, only its text in a comment, which holds nothing else. */
export function placeCopy(
	target: Cleared,
	{ text, part }: Copied,
	format: XmlElement | null = null,
): Placed {
	const isComment = threadOfText(target.document, target.place.in) !== undefined;
	const isPlain = part === undefined || isComment;
	return isPlain ? placeText(target, cleanText(text), format) : placePart(target, part, text);
}

/** The bookmark that a copied link to a place in this document names. */
function copiedPlace(document: OpenDocument, { text, part }: Copied) {
	const [, name] = COPIED_PLACE.exec(text) ?? [];
	return name === undefined || part !== undefined ? undefined : bookmarkNamed(document, name);
}

/** The document's package with a link to a place in it that reads the text there. */
function placeLink(
	target: Cleared,
	{ name, start, end }: NonNullable<ReturnType<typeof copiedPlace>>,
	format: XmlElement | null,
): Placed {
	const { document } = target;
	const marked = selectedText(document, { kind: "text", in: start.in, anchor: start, head: end });
	const [line = ""] = marked.split("\n");
	const shown = [...line].slice(0, LONGEST_LINK_TEXT).join("") || name;
	const { pack, start: from, end: to } = placeText(target, shown, format);
	const range = { ...emptyRange(from), end: to.offset };
	const link = { address: null, place: name, screenTip: null };
	return { pack: linkRange(openDocument(pack), range, link), start: from, end: to };
}

/** Puts a copy in place of what is selected, with the cursor after it. `format` is that of text typed there. */
export function pasteOver(
	before: OpenDocument,
	selected: Selection,
	copy: Copied,
	format: XmlElement | null,
): { readonly pack: OfficePackage; readonly selection: Selection } | undefined {
	const document = withHeaderAt(before, cursorPlace(selected)?.in ?? null);
	const isPlain = copy.part === undefined;
	if (isPlain && selected.kind === "cells") {
		return replaceCells(document, selected.cells, cleanText(copy.text), format);
	}
	const target = cleared(document, selected);
	if (target === undefined) return undefined;
	const bookmark = copiedPlace(target.document, copy);
	const { pack, end } =
		bookmark === undefined ? placeCopy(target, copy, format) : placeLink(target, bookmark, format);
	return { pack, selection: cursorAt(end) };
}
