import type { PressChange } from "@openware/tool-sdk/headless";
import { OBJECT, type Piece, readInline, type Span, spansWithin } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { markChanges, propertiesIn } from "./paragraph-parts.ts";
import { readingOrder } from "./passages.ts";
import { remembered } from "./remembered.ts";
import { type Block, type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import type { XmlElement } from "./xml.ts";

/** What each element that tracks a change makes of the text in it. */
const KINDS: Readonly<Record<string, PressChange["kind"]>> = {
	"w:ins": "Inserted",
	"w:del": "Deleted",
	"w:moveFrom": "Moved from",
	"w:moveTo": "Moved to",
};

type Tracked = Pick<PressChange, "kind" | "author" | "date" | "text" | "start">;

/** A tracked change, or the part of one that is in one paragraph. */
export interface ParagraphChange extends Tracked {
	/** Where it ends in the paragraph, whose mark counts as one more character of its text. */
	readonly end: number;
}

function changeOf({ name, attributes }: XmlElement, kind = KINDS[name]) {
	if (kind === undefined) return undefined;
	return { kind, author: attributes["w:author"] ?? "", date: attributes["w:date"] ?? "" };
}

/** The text of an element, a floating object in it counting as a character here too. */
function textOfSpan(span: Span, pieces: ReadonlyMap<XmlElement, Piece>): string {
	return spansWithin([span])
		.map(({ element }) => pieces.get(element))
		.map((piece) => (piece === undefined ? "" : piece.text || OBJECT))
		.join("");
}

/** Changes in the order of the text, each with those of its kind and author that go on where it ends as one. */
function together<Change extends Tracked>(
	changes: readonly Change[],
	/** Puts a change and the next one together, unless that does not go on where the first ends. */
	join: (one: Change, other: Change) => Change | undefined,
): Change[] {
	const joined: Change[] = [];
	/** The place among them of the last one of each kind and author. */
	const places = new Map<string, number>();
	for (const each of changes) {
		const key = `${each.kind} ${each.author}`;
		const at = places.get(key) ?? -1;
		const before = joined[at];
		const whole = before && join(before, each);
		if (whole !== undefined) joined[at] = whole;
		else {
			places.set(key, joined.length);
			joined.push(each);
		}
	}
	return joined;
}

/** The changes of what stands in a paragraph, leaving out those that hold no text. */
function changesOfText(paragraph: XmlElement): ParagraphChange[] {
	const { spans, pieces } = readInline(paragraph);
	const byElement = new Map(pieces.map((piece) => [piece.element, piece]));
	return spansWithin(spans).flatMap((span) => {
		const change = changeOf(span.element);
		if (change === undefined) return [];
		const text = textOfSpan(span, byElement);
		return text === "" ? [] : [{ ...change, text, start: span.start, end: span.end }];
	});
}

function changesOfMark(paragraph: XmlElement): ParagraphChange[] {
	const { length } = readInline(paragraph).text;
	return markChanges(propertiesIn(paragraph)).flatMap((element) => {
		const change = changeOf(element);
		if (change === undefined) return [];
		return [{ ...change, text: "\n", start: length, end: length + 1 }];
	});
}

function readChanges(paragraph: XmlElement): ParagraphChange[] {
	const changes = [...changesOfText(paragraph), ...changesOfMark(paragraph)];
	return together(changes, (one, other) => {
		if (one.end !== other.start) return undefined;
		return { ...one, end: other.end, text: one.text + other.text };
	});
}

/** The tracked changes in a paragraph, that of its mark the last. */
export const changesInParagraph = remembered(readChanges);

/** A tracked change of the document. */
interface DocumentChange extends Tracked {
	readonly paragraph: ParagraphBlock;
	/** Where it ends: an offset of its last paragraph, or the start of the block after that when it holds that one's mark. */
	readonly last: Block | undefined;
	readonly end: number;
}

/** The block after a paragraph in its text. */
function blockAfter(paragraph: ParagraphBlock): Block | undefined {
	const { blocks } = paragraph.story;
	return blocks[blocks.indexOf(paragraph) + 1];
}

function documentChanges(paragraph: ParagraphBlock): DocumentChange[] {
	const { length } = readInline(paragraph.element).text;
	return changesInParagraph(paragraph.element).map(({ end, ...change }) => {
		const holdsMark = end > length;
		const last = holdsMark ? blockAfter(paragraph) : paragraph;
		return { ...change, paragraph, last, end: holdsMark ? 0 : end };
	});
}

function readDocumentChanges(document: OpenDocument): PressChange[] {
	const paragraphs = readingOrder(document).flatMap(paragraphsWithin);
	const changes = together(paragraphs.flatMap(documentChanges), (one, other) => {
		if (one.last !== other.paragraph || one.end !== other.start) return undefined;
		return { ...one, last: other.last, end: other.end, text: one.text + other.text };
	});
	return changes.map(({ paragraph, last: _, ...change }, index) => ({
		...change,
		number: index + 1,
		description: "",
		paragraph: paragraph.number,
		in: paragraph.story.where,
		shown: true,
	}));
}

/** The tracked changes of a document in its order, as the session's state gives them. */
export const changesIn = remembered(readDocumentChanges);
