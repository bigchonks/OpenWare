import type { PressPlace } from "@openware/tool-sdk/headless";
import { readInline } from "./inline.ts";
import { type NoteKind, type NotePlace, noteIn, notePlace } from "./note-place.ts";
import { numberText } from "./number-text.ts";
import { findPart, type OfficePackage, relatedPart } from "./package.ts";
import { type ParagraphBlock, paragraphsWithin, readStory, type Story } from "./stories.ts";
import { childrenNamed, type XmlElement } from "./xml.ts";

/** A footnote or endnote, and where its mark stands in the text. */
export interface Note extends NotePlace {
	/** The w:id that its mark names it by. */
	readonly id: string;
	/** What its mark reads. */
	readonly mark: string;
	/** The element that stands for its mark in the text. */
	readonly reference: XmlElement;
	/** The paragraph that its mark is in, and the offset before that. */
	readonly paragraph: ParagraphBlock;
	readonly offset: number;
	readonly story: Story;
}

/** The notes of each kind in the order of their marks in the text. */
export type Notes = Readonly<Record<NoteKind, readonly Note[]>>;

/** How the marks of each kind are written, as w:numFmt names it. */
const FORMATS: Readonly<Record<NoteKind, string>> = { footnote: "decimal", endnote: "lowerRoman" };

/** A note's own mark and the space after it, at the start of its text. */
const OWN_MARK = /^\uFFFC?[ \t]?/;

/** The notes of a part by their ids, without the lines that part them from the text. */
function notesInPart(root: XmlElement | undefined, kind: NoteKind): Map<string, XmlElement> {
	const notes = childrenNamed(root, `w:${kind}`).filter(
		({ attributes }) => (attributes["w:type"] ?? "normal") === "normal",
	);
	return new Map(notes.map((note) => [note.attributes["w:id"] ?? "", note]));
}

/** The marks of a kind in the paragraphs of a text, in order. */
function referencesIn(paragraphs: readonly ParagraphBlock[], kind: NoteKind) {
	const name = `w:${kind}Reference`;
	return paragraphs.flatMap((paragraph) =>
		readInline(paragraph.element)
			.pieces.filter(({ element }) => element.name === name)
			.map(({ element, start }) => ({ paragraph, reference: element, offset: start })),
	);
}

function readKind(
	pack: OfficePackage,
	main: string,
	paragraphs: readonly ParagraphBlock[],
	kind: NoteKind,
): Note[] {
	const part = relatedPart(pack, main, `${kind}s`);
	const root = part === undefined ? undefined : findPart(pack, part);
	if (part === undefined || root === undefined) return [];
	const written = notesInPart(root, kind);
	const notes: Note[] = [];
	for (const found of referencesIn(paragraphs, kind)) {
		const id = found.reference.attributes["w:id"] ?? "";
		const element = written.get(id);
		if (element === undefined) continue;
		const place = { kind, number: notes.length + 1 };
		const plain = { tableStyle: undefined, automatic: undefined };
		const story = readStory({ where: noteIn(place), part, trail: [root, element], ...plain });
		if (story.paragraphs.length === 0) continue;
		notes.push({ ...found, ...place, id, story, mark: numberText(place.number, FORMATS[kind]) });
	}
	return notes;
}

/** Reads the notes whose marks stand in the body of the document at `main`. */
export function readNotes(pack: OfficePackage, main: string, body: Story): Notes {
	const paragraphs = paragraphsWithin(body);
	return {
		footnote: readKind(pack, main, paragraphs, "footnote"),
		endnote: readKind(pack, main, paragraphs, "endnote"),
	};
}

/** The note that a text is or is in, or undefined for any other text. */
export function noteAround(notes: Notes, where: Story["where"]): Note | undefined {
	const place = notePlace(where);
	return place && notes[place.kind][place.number - 1];
}

/** A note's text without its own mark and the space after that, its paragraphs joined by line ends. */
export function noteText({ story }: Note): string {
	return story.paragraphs
		.map(({ element }) => readInline(element).text)
		.join("\n")
		.replace(OWN_MARK, "");
}

/** The place in a note's text after its own mark and the space after that. */
export function noteStart({ story }: Note): PressPlace {
	const [first] = story.paragraphs;
	const text = first === undefined ? "" : readInline(first.element).text;
	const [own = ""] = OWN_MARK.exec(text) ?? [];
	return { in: story.where, paragraph: 1, offset: own.length };
}

/** The place just before a note's mark in the text. */
export function markPlace({ paragraph, offset }: Note): PressPlace {
	return { in: paragraph.story.where, paragraph: paragraph.number, offset };
}

/** The kind of the note whose mark, in the text or in the note itself, stands after an offset of a paragraph, or undefined where none does. */
export function noteMarkAfter({ element }: ParagraphBlock, offset: number): NoteKind | undefined {
	const piece = readInline(element).pieces.find(
		({ start, text }) => start === offset && text !== "",
	);
	const [, kind] = /^w:(footnote|endnote)Ref(?:erence)?$/.exec(piece?.element.name ?? "") ?? [];
	return kind === "footnote" || kind === "endnote" ? kind : undefined;
}
