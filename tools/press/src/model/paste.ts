import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { withHeaderAt } from "./blank-headers.ts";
import { bookmarkNamed } from "./bookmarks.ts";
import { broughtCopy } from "./brought-copy.ts";
import { threadOfText } from "./commented-text.ts";
import type { Copied, CopiedPart } from "./copied.ts";
import { textAlone } from "./copied-text.ts";
import { objectsDeleted } from "./delete-objects.ts";
import { emptyCells, replaceCells } from "./edit-cells.ts";
import { cleanText, textRuns } from "./edit-inline.ts";
import { linkRange } from "./edit-links.ts";
import { replaceRange, typingProperties } from "./edit-text.ts";
import { contentOf } from "./inline.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { option } from "./options.ts";
import type { OfficePackage } from "./package.ts";
import { paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { endOfCell, pasteIntoTable } from "./paste-cells.ts";
import type { PasteMode } from "./paste-mode.ts";
import { type Placed, placeBlocks } from "./place-blocks.ts";
import { placeholderAt } from "./placeholders.ts";
import { paragraphIn, storyAt } from "./places.ts";
import { cursorAt, cursorPlace, isEmpty, rangeOf, type Selection } from "./selection.ts";
import { selectedText } from "./state.ts";
import { spacesAround } from "./whole-words.ts";
import type { XmlElement } from "./xml.ts";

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

/** How a copy is pasted. */
export interface PasteLook {
	readonly mode: PasteMode;
	/** The formatting of text typed at the place, or null for that of the text around it. */
	readonly format: XmlElement | null;
}

/** As what is moved is put in a place: with its formatting, in the styles there. */
const AS_IT_IS: PasteLook = { mode: "Use Destination Styles", format: null };

/** Puts what was copied with its formatting at a place, in the way that a mode has it. */
function placePart(
	{ document, place }: Cleared,
	part: CopiedPart,
	text: string,
	{ mode, format }: PasteLook,
): Placed {
	const story = storyAt(document, place.in);
	const look = typingProperties(story, emptyRange(place));
	const around = {
		paragraph: propertiesIn(paragraphIn(story, place.paragraph).element),
		text: format ?? look,
	};
	const { pack, elements } = broughtCopy(part, { document, story, around, mode });
	const ready = openDocument(pack);
	const [table] = elements;
	const inTable = part.kind === "cells" && table && pasteIntoTable(ready, place, part, table);
	if (inTable) return { ...inTable, start: place };
	const none = { before: false, after: false };
	const isSpaced = part.isWords && option("smartCutPaste");
	const spaces = isSpaced ? spacesAround(ready, place, { first: text, last: text }) : none;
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
	look: PasteLook = AS_IT_IS,
): Placed {
	const isComment = threadOfText(target.document, target.place.in) !== undefined;
	const isPlain = part === undefined || isComment;
	return isPlain
		? placeText(target, cleanText(text), look.format)
		: placePart(target, part, text, look);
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

/** Puts a copy in place of what is selected, with the cursor after it. */
export function pasteOver(
	before: OpenDocument,
	selected: Selection,
	copied: Copied,
	look: PasteLook,
): { readonly pack: OfficePackage; readonly selection: Selection } | undefined {
	const document = withHeaderAt(before, cursorPlace(selected)?.in ?? null);
	const { mode, format } = look;
	const copy = mode === "Keep Text Only" ? textAlone(copied) : copied;
	const isPlain = copy.part === undefined;
	if (isPlain && selected.kind === "cells") {
		return replaceCells(document, selected.cells, cleanText(copy.text), format);
	}
	const target = cleared(document, selected);
	if (target === undefined) return undefined;
	const bookmark = copiedPlace(target.document, copy);
	const { pack, end } =
		bookmark === undefined ? placeCopy(target, copy, look) : placeLink(target, bookmark, format);
	return { pack, selection: cursorAt(end) };
}
