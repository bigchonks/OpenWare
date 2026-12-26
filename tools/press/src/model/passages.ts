import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { COLUMN_BREAK } from "./edit-inline.ts";
import { type Piece, readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { paragraphAt, type Where } from "./places.ts";
import { ENDNOTE_MARK, FOOTNOTE_MARK, GRAPHIC, SECTION_BREAK } from "./search-codes.ts";
import type { ParagraphBlock, Story } from "./stories.ts";
import { findChild } from "./xml.ts";

/** Paragraphs that follow one another in one text, with no table between them, as a search reads them. */
export interface Passage {
	readonly in: Where;
	readonly paragraphs: readonly ParagraphBlock[];
	/** Where each paragraph starts in the text. */
	readonly starts: readonly number[];
	/** Their text, with "\n" for the mark between two of them. */
	readonly text: string;
	/** The same text with a character of its own for each thing that a search tells apart: the marks of notes, graphics, column breaks and the marks that end sections. */
	readonly searched: string;
}

/** A place in the passages of a document. */
export interface PassagePlace {
	/** The passage's place among them, from 0. */
	readonly passage: number;
	readonly offset: number;
}

/** The texts beside the body in the order they are read in, by what names each. */
const READING_ORDER = ["object", "header", "footer", "footnote", "endnote", "comment"];

function readingRank({ where }: Story): number {
	return where === null ? -1 : READING_ORDER.findIndex((kind) => kind in where);
}

/** The body and then the other texts as they are read, each once: a header that several sections show is one text. */
export function readingOrder({ stories }: OpenDocument): Story[] {
	const holders = new Set<unknown>();
	const once = stories.filter(({ trail }) => {
		const holder = trail.at(-1);
		const isNew = !holders.has(holder);
		holders.add(holder);
		return isNew;
	});
	return once.sort((one, other) => readingRank(one) - readingRank(other));
}

/** What a search reads for elements that the text writes as others. */
const SEARCHED: Readonly<Record<string, string>> = {
	"w:footnoteReference": FOOTNOTE_MARK,
	"w:endnoteReference": ENDNOTE_MARK,
	"w:drawing": GRAPHIC,
	"w:pict": GRAPHIC,
	"w:object": GRAPHIC,
};

function searchedPiece({ element, text }: Piece): string {
	if (text === "") return "";
	if (element.attributes["w:type"] === "column") return COLUMN_BREAK;
	return SEARCHED[element.name] ?? text;
}

function searchedText({ element }: ParagraphBlock): string {
	return readInline(element).pieces.map(searchedPiece).join("");
}

function endsSection({ element }: ParagraphBlock): boolean {
	return findChild(element, "w:pPr/w:sectPr") !== undefined;
}

/** The searched text of paragraphs that follow one another, with their marks between them. */
function searchedPassage(paragraphs: readonly ParagraphBlock[]): string {
	return paragraphs
		.map((paragraph, at) => {
			const mark = endsSection(paragraph) ? SECTION_BREAK : "\n";
			return searchedText(paragraph) + (at < paragraphs.length - 1 ? mark : "");
		})
		.join("");
}

function passageOf(paragraphs: readonly ParagraphBlock[], where: Where): Passage {
	const texts = paragraphs.map(({ element }) => readInline(element).text);
	const starts: number[] = [];
	let start = 0;
	for (const text of texts) {
		starts.push(start);
		start += text.length + 1;
	}
	const searched = searchedPassage(paragraphs);
	return { in: where, paragraphs, starts, text: texts.join("\n"), searched };
}

/** The passages of a text and, where its tables stand, those of their cells. */
function passagesWithin({ blocks, where }: Story): Passage[] {
	const passages: Passage[] = [];
	let paragraphs: ParagraphBlock[] = [];
	const endPassage = () => {
		if (paragraphs.length > 0) passages.push(passageOf(paragraphs, where));
		paragraphs = [];
	};
	for (const block of blocks) {
		if (block.kind === "paragraph") {
			paragraphs.push(block);
			continue;
		}
		endPassage();
		const cells = block.rows.flatMap((row) => row.cells).filter((cell) => !cell.continues);
		for (const { story } of cells) passages.push(...passagesWithin(story));
	}
	endPassage();
	return passages;
}

const read = new WeakMap<OpenDocument, readonly Passage[]>();

/** The passages of a document in reading order: the body's with its tables, then those of the other texts. */
export function passagesOf(document: OpenDocument): readonly Passage[] {
	const known = read.get(document);
	if (known !== undefined) return known;
	const passages = readingOrder(document).flatMap(passagesWithin);
	read.set(document, passages);
	return passages;
}

/** Where a place of the document is in its passages. */
export function passagePlace(document: OpenDocument, place: PressPlace): PassagePlace {
	const { element } = paragraphAt(document, place);
	const passages = passagesOf(document);
	for (const [passage, { paragraphs, starts }] of passages.entries()) {
		const at = paragraphs.findIndex((each) => each.element === element);
		const start = starts[at];
		if (start !== undefined) return { passage, offset: start + place.offset };
	}
	return { passage: 0, offset: 0 };
}

export function comparePassagePlaces(one: PassagePlace, other: PassagePlace): number {
	return one.passage - other.passage || one.offset - other.offset;
}

/** The place among a passage's paragraphs of the one that holds an offset. */
function paragraphHolding(starts: readonly number[], offset: number): number {
	let first = 0;
	let last = starts.length - 1;
	while (first < last) {
		const middle = Math.ceil((first + last) / 2);
		if ((starts[middle] ?? 0) <= offset) first = middle;
		else last = middle - 1;
	}
	return first;
}

/** The paragraph's number and the offset in it that an offset of a passage stands for. */
function spotAt({ paragraphs, starts }: Passage, offset: number) {
	const at = paragraphHolding(starts, offset);
	const paragraph = paragraphs[at];
	const length = paragraph === undefined ? 0 : readInline(paragraph.element).text.length;
	return {
		paragraph: paragraph?.number ?? 1,
		offset: Math.min(length, offset - (starts[at] ?? 0)),
	};
}

/** The range of the document that a stretch of a passage is. */
export function rangeInPassage(passage: Passage, start: number, end: number): PressRange {
	const from = spotAt(passage, start);
	const to = spotAt(passage, end);
	return {
		in: passage.in,
		paragraph: from.paragraph,
		start: from.offset,
		to: to.paragraph,
		end: to.offset,
	};
}
