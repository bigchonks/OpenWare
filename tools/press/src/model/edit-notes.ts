import type { PressPlace } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import { replaceStretch, textRuns } from "./edit-inline.ts";
import type { Change } from "./edit-text.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { ensurePart } from "./ensure-part.ts";
import { readInline } from "./inline.ts";
import type { NoteKind } from "./note-place.ts";
import { noteStart } from "./notes.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { findPart, type OfficePackage, readPart, relatedPart, withPart } from "./package.ts";
import { paragraphAt } from "./places.ts";
import { withProperty } from "./properties.ts";
import { cursorAt } from "./selection.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The lines that part notes from the text, by their w:type, each with the id that Word gives it. */
const SEPARATORS = [
	["separator", -1],
	["continuationSeparator", 0],
] as const;

const KINDS: readonly NoteKind[] = ["footnote", "endnote"];

const STYLES = {
	footnote: { text: "Footnote Text", mark: "Footnote Reference" },
	endnote: { text: "Endnote Text", mark: "Endnote Reference" },
} as const;

/** The note that holds one of the lines that part notes from the text. */
function separatorNote(kind: NoteKind, [type, id]: (typeof SEPARATORS)[number]): XmlElement {
	const spacing = element("w:spacing", { "w:after": 0, "w:line": 240, "w:lineRule": "auto" });
	return element(`w:${kind}`, { "w:type": type, "w:id": id }, [
		element("w:p", {}, [
			element("w:pPr", {}, [spacing]),
			element("w:r", {}, [element(`w:${type}`)]),
		]),
	]);
}

/** The package with the settings naming the lines that part the notes of a kind from the text. */
function withSeparatorSettings(pack: OfficePackage, main: string, kind: NoteKind): OfficePackage {
	const { pack: holder, path } = ensurePart(pack, main, "settings");
	const root = readPart(holder, path);
	const own = findChild(root, `w:${kind}Pr`) ?? element(`w:${kind}Pr`);
	const others = childElements(own).filter(({ name }) => name !== `w:${kind}`);
	const lines = SEPARATORS.map(([, id]) => element(`w:${kind}`, { "w:id": id }));
	return withPart(holder, path, withProperty(root, withChildren(own, [...others, ...lines])));
}

/** The package with a part for the notes of a kind that holds the lines above them, and its path. */
function ensureNotes({ pack, main }: Pick<OpenDocument, "pack" | "main">, kind: NoteKind) {
	const { pack: holder, path } = ensurePart(pack, main, `${kind}s`);
	const root = readPart(holder, path);
	if (childrenNamed(root, `w:${kind}`).length > 0) return { pack: holder, path };
	// What is put in a note later, such as a link, needs the namespaces that the text has.
	const attributes = { ...readPart(holder, main).attributes, ...root.attributes };
	const lines = SEPARATORS.map((separator) => separatorNote(kind, separator));
	const filled = withPart(holder, path, { ...root, attributes, children: lines });
	return { pack: withSeparatorSettings(filled, main, kind), path };
}

/** A run that holds a mark in a character style. */
function markRun(style: string, mark: XmlElement): XmlElement {
	return element("w:r", {}, [
		element("w:rPr", {}, [element("w:rStyle", { "w:val": style })]),
		mark,
	]);
}

/** The document with an empty note that no mark in the text names yet, and the run of that mark. */
function addNote(document: OpenDocument, kind: NoteKind) {
	const { main } = document;
	const text = ensureBuiltInStyle(document, STYLES[kind].text);
	const mark = ensureBuiltInStyle({ ...document, pack: text.pack }, STYLES[kind].mark);
	const { pack, path } = ensureNotes({ pack: mark.pack, main }, kind);
	const root = readPart(pack, path);
	const taken = childElements(root).map((note) => numberAttribute(note, "w:id", 0));
	const id = Math.max(0, ...taken) + 1;
	const paragraph = element("w:p", {}, [
		element("w:pPr", {}, [element("w:pStyle", { "w:val": text.id })]),
		markRun(mark.id, element(`w:${kind}Ref`)),
		...textRuns(" ", undefined),
	]);
	const note = element(`w:${kind}`, { "w:id": id }, [paragraph]);
	return {
		id: String(id),
		pack: withPart(pack, path, withChildren(root, [...root.children, note])),
		reference: markRun(mark.id, element(`w:${kind}Reference`, { "w:id": id })),
	};
}

/** Puts the mark of a new note at a place of the body, and the cursor in that note's text. */
export function insertNote(document: OpenDocument, place: PressPlace, kind: NoteKind): Change {
	const { id, pack: holder, reference } = addNote(document, kind);
	const block = paragraphAt(document, place);
	const stretch = { from: place.offset, to: place.offset };
	const marked = (paragraph: XmlElement) => {
		const own = childElements(paragraph).filter(({ name }) => name === "w:pPr");
		const content = replaceStretch(readInline(paragraph).spans, stretch, [reference]);
		return withChildren(paragraph, [...own, ...content]);
	};
	const pack = changeParagraphs({ pack: holder }, new Map([[block, marked]]));
	const added = openDocument(pack).notes[kind].find((note) => note.id === id);
	if (added === undefined) throw new Error("The new note has no mark in the text");
	return { pack, selection: cursorAt(noteStart(added)) };
}

/** The ids of the notes of a kind that marks anywhere in an element name. */
function namedNotes(parent: XmlElement, kind: NoteKind, found = new Set<string>()): Set<string> {
	for (const child of childElements(parent)) {
		if (child.name === `w:${kind}Reference`) found.add(child.attributes["w:id"] ?? "");
		else namedNotes(child, kind, found);
	}
	return found;
}

function withoutLostOf(pack: OfficePackage, main: string, kind: NoteKind): OfficePackage {
	const path = relatedPart(pack, main, `${kind}s`);
	const root = path === undefined ? undefined : findPart(pack, path);
	if (path === undefined || root === undefined) return pack;
	const named = namedNotes(readPart(pack, main), kind);
	const notes = childElements(root);
	const kept = notes.filter(
		({ attributes }) =>
			(attributes["w:type"] ?? "normal") !== "normal" || named.has(attributes["w:id"] ?? ""),
	);
	return kept.length === notes.length ? pack : withPart(pack, path, withChildren(root, kept));
}

/** The document's package without the notes whose marks were deleted, as it is saved. */
export function withoutLostNotes({ pack, main }: OpenDocument): OfficePackage {
	return KINDS.reduce((kept, kind) => withoutLostOf(kept, main, kind), pack);
}
