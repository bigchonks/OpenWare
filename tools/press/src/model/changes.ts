import type { PressChange } from "@openware/tool-sdk/headless";
import { describeFont, describeParagraph } from "./change-description.ts";
import { OBJECT, type Piece, readInline, type Span, spansWithin } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import { markChanges, propertiesIn } from "./paragraph-parts.ts";
import { readingOrder } from "./passages.ts";
import { remembered } from "./remembered.ts";
import { type Block, type ParagraphBlock, paragraphsWithin } from "./stories.ts";
import type { TextPart } from "./text-parts.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** What each element that tracks a change makes of the text in it. */
const KINDS: Readonly<Record<string, PressChange["kind"]>> = {
	"w:ins": "Inserted",
	"w:del": "Deleted",
	"w:moveFrom": "Moved from",
	"w:moveTo": "Moved to",
};

interface Tracked
	extends Pick<PressChange, "kind" | "author" | "date" | "text" | "start" | "description"> {
	/** The elements that record it, such as w:ins or w:rPrChange. */
	readonly elements: readonly XmlElement[];
}

/** A tracked change, or the part of one that is in one paragraph. */
export interface ParagraphChange extends Tracked {
	/** Where it ends in the paragraph, whose mark counts as one more character of its text. */
	readonly end: number;
}

/** What an element records of a change. */
function recordOf(element: XmlElement, kind: PressChange["kind"], description = "") {
	const author = element.attributes["w:author"] ?? "";
	const date = element.attributes["w:date"] ?? "";
	return { kind, author, date, description, elements: [element] };
}

/** The change of the text that an element holds, or of a mark that holds it. */
function changeOf(element: XmlElement) {
	const kind = KINDS[element.name];
	return kind === undefined ? undefined : recordOf(element, kind);
}

/** The change that some character properties, a w:rPr, record of themselves. */
function fontChangeOf(properties: XmlElement | undefined) {
	const record = findChild(properties, "w:rPrChange");
	if (properties === undefined || record === undefined) return undefined;
	return recordOf(record, "Formatted", describeFont(properties, record));
}

/** The text of an element, a floating object in it counting as a character here too. */
function textOfSpan(span: Span, pieces: ReadonlyMap<XmlElement, Piece>): string {
	return spansWithin([span])
		.map(({ element }) => pieces.get(element))
		.map((piece) => (piece === undefined ? "" : piece.text || OBJECT))
		.join("");
}

/** Changes in the order of the text, each with those of its kind, author and formatting that go on where it ends as one. */
function together<Change extends Tracked>(
	changes: readonly Change[],
	/** Puts a change and the next one together, unless that does not go on where the first ends. */
	join: (one: Change, other: Change) => Change | undefined,
): Change[] {
	const joined: Change[] = [];
	/** The place among them of the last one of each kind, author and formatting. */
	const places = new Map<string, number>();
	for (const each of changes) {
		const key = JSON.stringify([each.kind, each.author, each.description]);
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
		const isRun = span.element.name === "w:r";
		const change = isRun ? fontChangeOf(findChild(span.element, "w:rPr")) : changeOf(span.element);
		if (change === undefined) return [];
		const text = textOfSpan(span, byElement);
		return text === "" ? [] : [{ ...change, text, start: span.start, end: span.end }];
	});
}

function changesOfMark(paragraph: XmlElement): ParagraphChange[] {
	const { length } = readInline(paragraph).text;
	const properties = propertiesIn(paragraph);
	const formatted = fontChangeOf(findChild(properties, "w:rPr"));
	return [...markChanges(properties).map(changeOf), formatted].flatMap((change) =>
		change === undefined ? [] : [{ ...change, text: "\n", start: length, end: length + 1 }],
	);
}

/** The change of a paragraph's own formatting, which is on all of it. */
function changesOfFormatting(paragraph: XmlElement): ParagraphChange[] {
	const properties = propertiesIn(paragraph);
	const record = findChild(properties, "w:pPrChange");
	if (record === undefined) return [];
	const change = recordOf(record, "Formatted", describeParagraph(properties, record));
	const { text } = readInline(paragraph);
	return [{ ...change, text: `${text}\n`, start: 0, end: text.length + 1 }];
}

/** Two changes as one, the second going on where the first ends. */
function joinedChange<Change extends Tracked>(one: Change, other: Change): Change {
	const elements = [...one.elements, ...other.elements];
	return { ...one, text: one.text + other.text, elements };
}

function readChanges(paragraph: XmlElement): ParagraphChange[] {
	const changes = [
		...changesOfFormatting(paragraph),
		...changesOfText(paragraph),
		...changesOfMark(paragraph),
	];
	return together(changes, (one, other) => {
		if (one.end !== other.start) return undefined;
		return { ...joinedChange(one, other), end: other.end };
	});
}

/** The tracked changes in a paragraph, that of its mark the last. */
export const changesInParagraph = remembered(readChanges);

/** A tracked change of the document. */
interface DocumentChange extends Tracked {
	/** The parts of paragraphs that it is on, in the order of the text. */
	readonly parts: readonly TextPart[];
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
		const mark = end > length;
		const last = mark ? blockAfter(paragraph) : paragraph;
		const part = { paragraph, from: change.start, to: Math.min(end, length), mark };
		return { ...change, parts: [part], last, end: mark ? 0 : end };
	});
}

/** A tracked change as the session's state gives it, and where the document records it. */
export interface TrackedChange extends Pick<DocumentChange, "elements" | "parts"> {
	readonly state: PressChange;
}

function readDocumentChanges(document: OpenDocument): TrackedChange[] {
	const paragraphs = readingOrder(document).flatMap(paragraphsWithin);
	const changes = together(paragraphs.flatMap(documentChanges), (one, other) => {
		const [next] = other.parts;
		if (one.last !== next?.paragraph || one.end !== other.start) return undefined;
		const parts = [...one.parts, ...other.parts];
		return { ...joinedChange(one, other), parts, last: other.last, end: other.end };
	});
	return changes.map(({ elements, parts, last: _, ...change }, index) => {
		const paragraph = parts[0]?.paragraph;
		const state = {
			...change,
			number: index + 1,
			paragraph: paragraph?.number ?? 1,
			in: paragraph?.story.where ?? null,
			shown: true,
		};
		return { state, elements, parts };
	});
}

/** The tracked changes of a document in its order. */
export const trackedChanges = remembered(readDocumentChanges);

/** The tracked changes of a document in its order, as the session's state gives them. */
export const changesIn = remembered((document: OpenDocument) =>
	trackedChanges(document).map(({ state }) => state),
);
