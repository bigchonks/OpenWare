import { type Stretch, splitSpans, textRuns } from "./edit-inline.ts";
import { contentOf, isDeletion, readElements, readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import {
	joinedProperties,
	markChanges,
	paragraphWith,
	propertiesIn,
	withMarkChanges,
} from "./paragraph-parts.ts";
import { lengthOf } from "./places.ts";
import type { Block, ParagraphBlock } from "./stories.ts";
import {
	asInserted,
	changeElement,
	deleteTracked,
	insertTracked,
	isOwnInsertion,
	joinChanges,
} from "./tracked-inline.ts";
import { currentStamp, type Stamp } from "./tracking.ts";
import { paragraphsOfLines, type TextStretch, type Typed } from "./typed-lines.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

// Paragraphs while their changes are tracked: a mark deleted keeps the two that it parts until that is accepted.

/** Whether deleting a paragraph's mark leaves no record, as the one who deletes it put it there. */
export function isOwnMark(paragraph: XmlElement, stamp: Stamp): boolean {
	return markChanges(propertiesIn(paragraph)).some((change) => isOwnInsertion(change, stamp));
}

function isTextDeleted(paragraph: XmlElement, { from, to }: Stretch): boolean {
	return readInline(paragraph)
		.pieces.filter((piece) => piece.start < to && from < piece.start + piece.text.length)
		.every(({ change }) => change === "deleted");
}

function isMarkDeleted(paragraph: XmlElement): boolean {
	return markChanges(propertiesIn(paragraph)).some(isDeletion);
}

/** Whether all that a stretch holds is deleted already, the marks between its paragraphs too. */
export function isDeletedStretch({ blocks, start, end }: TextStretch): boolean {
	const areMarksDeleted = blocks.slice(0, -1).every((block) => isMarkDeleted(block.element));
	if (!areMarksDeleted) return false;
	return blocks.every((block, at) => {
		if (block.kind === "table") return false;
		const from = at === 0 ? start : 0;
		const to = at === blocks.length - 1 ? end : lengthOf(block);
		return isTextDeleted(block.element, { from, to });
	});
}

/** How many characters of a stretch go once it is deleted, as those that stay as deleted do not. */
export function lostLength(paragraph: XmlElement, stretch: Stretch): number {
	const stamp = currentStamp();
	if (stamp === undefined) return stretch.to - stretch.from;
	const { spans, text } = readInline(paragraph);
	return text.length - readElements(deleteTracked(spans, stretch, stamp)).text.length;
}

function withContent(paragraph: XmlElement, content: readonly XmlElement[]): XmlElement {
	return paragraphWith(paragraph.attributes, propertiesIn(paragraph), content);
}

function withStretchDeleted(paragraph: XmlElement, stretch: Stretch, stamp: Stamp): XmlElement {
	return withContent(paragraph, deleteTracked(readInline(paragraph).spans, stretch, stamp));
}

function withMarkDeleted(paragraph: XmlElement, stamp: Stamp): XmlElement {
	const properties = propertiesIn(paragraph);
	const changes = markChanges(properties);
	if (changes.some(isDeletion)) return paragraph;
	const marked = withMarkChanges(properties, [...changes, changeElement("w:del", stamp)]);
	return paragraphWith(paragraph.attributes, marked, contentOf(paragraph));
}

/** An element such as a table with all the text in it deleted. */
function withTextDeleted(holder: XmlElement, stamp: Stamp): XmlElement {
	if (holder.name === "w:p") {
		const { length } = readInline(holder).text;
		return withStretchDeleted(holder, { from: 0, to: length }, stamp);
	}
	const children = childElements(holder);
	if (children.length === 0) return holder;
	return withChildren(
		holder,
		children.map((child) => withTextDeleted(child, stamp)),
	);
}

/** New paragraphs with their text and marks inserted, while changes are tracked. */
export function insertedParagraphs(paragraphs: readonly XmlElement[]): readonly XmlElement[] {
	const stamp = currentStamp();
	if (stamp === undefined) return paragraphs;
	return paragraphs.map((paragraph) => {
		const marked = withMarkChanges(propertiesIn(paragraph), [changeElement("w:ins", stamp)]);
		return paragraphWith(paragraph.attributes, marked, asInserted(contentOf(paragraph)));
	});
}

/** Two paragraphs as one, the mark between them gone, `join` putting the elements of both together. */
export function joinedParagraph(
	one: XmlElement,
	other: XmlElement,
	join: (content: readonly XmlElement[]) => readonly XmlElement[],
): XmlElement {
	const isEmpty = readInline(one).text === "";
	const properties = joinedProperties(propertiesIn(one), propertiesIn(other), isEmpty);
	const content = join([...contentOf(one), ...contentOf(other)]);
	return paragraphWith(one.attributes, properties, content);
}

/** Deletes the blocks of a stretch one after another. */
class Deleter {
	/** What takes the place of each block so far. */
	readonly replaced: XmlElement[][] = [];
	/** The place among those of the paragraph deleted last. */
	at = 0;
	private readonly stamp: Stamp;
	/** How many characters the last paragraph has after what was deleted of it. */
	left = 0;
	/** Whether the mark of the paragraph deleted last is gone, so that the next one joins it. */
	private isOpen = false;

	constructor(stamp: Stamp) {
		this.stamp = stamp;
	}

	/** The paragraph deleted last, with those that joined it. */
	get paragraph(): XmlElement {
		const [paragraph] = this.replaced[this.at] ?? [];
		if (paragraph === undefined) throw new Error("No paragraph was deleted");
		return paragraph;
	}

	block(block: Block, stretch: Stretch, isLast: boolean): void {
		if (block.kind === "table") {
			this.replaced.push([withTextDeleted(block.element, this.stamp)]);
			this.isOpen = false;
			return;
		}
		this.left = lengthOf(block) - stretch.to;
		this.text(withStretchDeleted(block.element, stretch, this.stamp));
		if (!isLast) this.mark(block);
	}

	private text(paragraph: XmlElement): void {
		if (this.isOpen) {
			const join = (content: readonly XmlElement[]) => joinChanges(content, this.stamp);
			this.replaced[this.at] = [joinedParagraph(this.paragraph, paragraph, join)];
			this.replaced.push([]);
			return;
		}
		this.at = this.replaced.length;
		this.replaced.push([paragraph]);
	}

	private mark({ element }: ParagraphBlock): void {
		this.isOpen = isOwnMark(element, this.stamp);
		if (!this.isOpen) this.replaced[this.at] = [withMarkDeleted(this.paragraph, this.stamp)];
	}
}

function lengthOfBlock(block: Block): number {
	return block.kind === "table" ? 0 : lengthOf(block);
}

/** Deletes a stretch. The deletion's end is an offset of its last paragraph. */
function deleteStretch({ blocks, start, end }: TextStretch, stamp: Stamp) {
	const deleter = new Deleter(stamp);
	const last = blocks.length - 1;
	for (const [at, block] of blocks.entries()) {
		const from = at === 0 ? start : 0;
		const to = at === last ? end : lengthOfBlock(block);
		deleter.block(block, { from, to }, at === last);
	}
	const { replaced, at, paragraph, left } = deleter;
	return { replaced, at, paragraph, offset: readInline(paragraph).text.length - left };
}

/** The paragraphs that take the place of one once lines are typed at an offset of it, the marks that they start with inserted too. */
function withLines(
	document: OpenDocument,
	block: ParagraphBlock,
	{ offset, lines, stamp }: { offset: number; lines: readonly string[]; stamp: Stamp },
	properties: XmlElement | undefined,
): XmlElement[] {
	const { spans } = readInline(block.element);
	const [before, after] = splitSpans(spans, offset);
	const inserted = lines.map((line) =>
		line === "" ? [] : [changeElement("w:ins", stamp, textRuns(line, properties))],
	);
	const ends = { first: block, last: block, before, after };
	const made = paragraphsOfLines(document, ends, inserted, properties);
	return made.map((paragraph, at) => {
		const own = propertiesIn(paragraph);
		const isLast = at === made.length - 1;
		const marked = isLast ? own : withMarkChanges(own, [changeElement("w:ins", stamp)]);
		return paragraphWith(paragraph.attributes, marked, joinChanges(contentOf(paragraph), stamp));
	});
}

/** What typing in place of a stretch makes of it while changes are tracked: what was there stays as deleted, before what is typed. */
export function typedTracked(
	document: OpenDocument,
	stretch: TextStretch,
	{ text, stamp }: { text: string; stamp: Stamp },
	properties: XmlElement | undefined,
): Typed {
	const { replaced, at, paragraph, offset } = deleteStretch(stretch, stamp);
	const isLeft = (block: Block, index: number) =>
		block.kind === "paragraph" && replaced[index]?.length === 1;
	const above = stretch.blocks.slice(0, at).filter(isLeft).length;
	const lines = text.split("\n");
	const typed = lines.at(-1) ?? "";
	if (lines.length === 1) {
		const runs = textRuns(typed, properties);
		const content = insertTracked(readInline(paragraph).spans, offset, runs, stamp);
		return {
			replaced: replaced.with(at, [withContent(paragraph, content)]),
			caret: { paragraph: above, offset: offset + typed.length },
		};
	}
	const last = stretch.blocks.at(-1);
	if (last?.kind !== "paragraph") throw new Error("A stretch ends with no paragraph");
	const block = { ...last, element: paragraph };
	return {
		replaced: replaced.with(at, withLines(document, block, { offset, lines, stamp }, properties)),
		caret: { paragraph: above + lines.length - 1, offset: typed.length },
	};
}
