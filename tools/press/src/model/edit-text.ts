import type { PressPlace, PressRange } from "@openware/tool-sdk/headless";
import type { Edit } from "./document.ts";
import {
	plainProperties,
	propertiesFor,
	replaceStretch,
	type Stretch,
	splitSpans,
	textRuns,
	withoutAnchors,
} from "./edit-inline.ts";
import { keepShownHeaders } from "./edit-sections.ts";
import {
	listProperty,
	movedIn,
	movedOut,
	withIndent,
	withLevelMoved,
	withListIndent,
} from "./indents.ts";
import { contentOf, readElements, readInline } from "./inline.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { type OfficePackage, withPart } from "./package.ts";
import { joinedProperties, paragraphWith, propertiesIn } from "./paragraph-parts.ts";
import { blocksBetween, lengthOf, paragraphIn, storyAt } from "./places.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { cursorAt } from "./selection.ts";
import { type Block, type ParagraphBlock, replaceBlocks, type Story } from "./stories.ts";
import { isDeletedStretch, isOwnMark, typedTracked } from "./tracked-text.ts";
import { currentStamp } from "./tracking.ts";
import { type Ends, paragraphsOfLines, type TextStretch, type Typed } from "./typed-lines.ts";
import { childElements, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The document's package and where the cursor goes. */
export type Change = Pick<Edit, "pack" | "selection">;

/** A change that types text, with the place after it, where the cursor goes. */
interface TypedChange extends Change {
	readonly caret: PressPlace;
}

function withBlocksReplaced(
	{ pack }: OpenDocument,
	story: Story,
	changes: ReadonlyMap<XmlElement, readonly XmlElement[]>,
): OfficePackage {
	return withPart(pack, story.part, replaceBlocks(story, changes));
}

/** The first and the last paragraph of a stretch. */
function edgesOf({ blocks }: TextStretch): { first: ParagraphBlock; last: ParagraphBlock } {
	const first = blocks[0];
	const last = blocks.at(-1);
	if (first?.kind !== "paragraph" || last?.kind !== "paragraph") {
		throw new Error("A stretch starts and ends in a paragraph");
	}
	return { first, last };
}

function cutStretch(stretch: TextStretch): Ends {
	const { first, last } = edgesOf(stretch);
	const { start, end } = stretch;
	const { spans } = readInline(first.element);
	const to = first === last ? end : lengthOf(first);
	const left = replaceStretch(spans, { from: start, to }, []);
	if (first === last) {
		const [before, after] = splitAt(left, start);
		return { first, last, before, after };
	}
	const rest = replaceStretch(readInline(last.element).spans, { from: 0, to: end }, []);
	// The first paragraph goes with its mark where all of it is cut.
	return { first, last, before: start === 0 ? withoutAnchors(left) : left, after: rest };
}

function splitAt(content: readonly XmlElement[], offset: number) {
	return splitSpans(readElements(content).spans, offset);
}

/** The formatting that text typed in place of a range takes. */
export function typingProperties(story: Story, range: PressRange): XmlElement | undefined {
	const { element: paragraph } = paragraphIn(story, range.paragraph);
	const inline = readInline(paragraph);
	if (inline.text === "") return plainProperties(findChild(propertiesIn(paragraph), "w:rPr"));
	const to = range.to === range.paragraph ? range.end : inline.text.length;
	return propertiesFor(inline, { from: range.start, to });
}

/** The paragraph that a line typed in place of a stretch leaves of its first and its last one. */
function joinedByLine(
	{ first, last, before, after }: Ends,
	runs: readonly XmlElement[],
): XmlElement {
	const offset = readElements(before).text.length;
	const { spans } = readElements([...before, ...after]);
	const content = replaceStretch(spans, { from: offset, to: offset }, runs);
	const ending = propertiesIn(last.element);
	const kept = joinedProperties(propertiesIn(first.element), ending, offset === 0);
	return paragraphWith(first.element.attributes, kept, content);
}

/** A paragraph with runs in place of a part of its text. */
function typedInside(
	{ element: paragraph }: ParagraphBlock,
	stretch: Stretch,
	runs: readonly XmlElement[],
): XmlElement {
	const content = replaceStretch(readInline(paragraph).spans, stretch, runs);
	return paragraphWith(paragraph.attributes, propertiesIn(paragraph), content);
}

/** The paragraphs that take the place of a stretch's once lines are typed over it. */
function typedParagraphs(
	document: OpenDocument,
	stretch: TextStretch,
	lines: readonly string[],
	properties: XmlElement | undefined,
): XmlElement[] {
	const runs = lines.map((line) => textRuns(line, properties));
	if (lines.length > 1) return paragraphsOfLines(document, cutStretch(stretch), runs, properties);
	const { first, last } = edgesOf(stretch);
	if (first !== last) return [joinedByLine(cutStretch(stretch), runs.flat())];
	return [typedInside(first, { from: stretch.start, to: stretch.end }, runs.flat())];
}

/** What typing in place of a stretch makes of it, each "\n" in the text starting a paragraph. While changes are tracked, what was there stays as deleted. */
export function typedOver(
	document: OpenDocument,
	stretch: TextStretch,
	text: string,
	properties: XmlElement | undefined,
): Typed {
	const stamp = currentStamp();
	if (stamp !== undefined) return typedTracked(document, stretch, { text, stamp }, properties);
	const lines = text.split("\n");
	const typed = typedParagraphs(document, stretch, lines, properties);
	const start = lines.length === 1 ? stretch.start : 0;
	return {
		replaced: stretch.blocks.map((_, at) => (at === 0 ? typed : [])),
		caret: { paragraph: lines.length - 1, offset: start + (lines.at(-1)?.length ?? 0) },
	};
}

/** The document with the headers that go with the sections ending in a range kept, unless the marks that end them stay as deleted. */
function withHeadersKept(document: OpenDocument, range: PressRange): OpenDocument {
	const stamp = currentStamp();
	const endsSection = ({ element: paragraph }: Block) =>
		findChild(paragraph, "w:pPr/w:sectPr") !== undefined;
	const goes = ({ element: paragraph }: Block) =>
		stamp === undefined || isOwnMark(paragraph, stamp);
	const blocks = blocksBetween(storyAt(document, range.in), range);
	const loses = blocks.some((block) => endsSection(block) && goes(block));
	return loses ? keepShownHeaders(document, range) : document;
}

/** Whether all the text of a range is deleted already, as a tracked change. */
export function isDeletedRange(document: OpenDocument, range: PressRange): boolean {
	const { start, end } = range;
	const blocks = blocksBetween(storyAt(document, range.in), range);
	return isDeletedStretch({ blocks, start, end });
}

function typedChange(pack: OfficePackage, caret: PressPlace): TypedChange {
	return { pack, selection: cursorAt(caret), caret };
}

/** Types text in place of a range, each "\n" in it starting a paragraph, in the formatting `format` or else that beside it. */
export function replaceRange(
	before: OpenDocument,
	range: PressRange,
	text: string,
	format: XmlElement | null = null,
): TypedChange {
	const { in: where, paragraph, start, to, end } = range;
	if (text === "" && currentStamp() !== undefined && isDeletedRange(before, range)) {
		return typedChange(before.pack, { in: where, paragraph: to, offset: end });
	}
	const document = withHeadersKept(before, range);
	const story = storyAt(document, where);
	const blocks = blocksBetween(story, range);
	const properties = format === null ? typingProperties(story, range) : plainProperties(format);
	const { replaced, caret } = typedOver(document, { blocks, start, end }, text, properties);
	const changes = new Map(blocks.map((block, at) => [block.element, replaced[at] ?? []]));
	const after = { in: where, paragraph: paragraph + caret.paragraph, offset: caret.offset };
	return typedChange(withBlocksReplaced(document, story, changes), after);
}

/** A paragraph's own properties changed, the cursor staying at its start. */
function changeProperties(
	document: OpenDocument,
	{ element: paragraph, story, number }: ParagraphBlock,
	properties: XmlElement,
): Change {
	const changed = paragraphWith(paragraph.attributes, properties, contentOf(paragraph));
	return {
		pack: withBlocksReplaced(document, story, new Map([[paragraph, [changed]]])),
		selection: cursorAt({ in: story.where, paragraph: number, offset: 0 }),
	};
}

/** Whether a paragraph's style puts it in a list, without its own property. */
function isListedByStyle(document: OpenDocument, block: ParagraphBlock): boolean {
	const own = withoutProperties(propertiesIn(block.element), "w:numPr");
	const plain = { ...block, element: paragraphWith({}, own, []) };
	return document.looks.paragraph(plain).list !== undefined;
}

/** A list item's properties once it is in no list, its text staying where it was. */
function withoutList(document: OpenDocument, block: ParagraphBlock): XmlElement {
	const own = propertiesIn(block.element);
	const { left } = document.looks.paragraph(block).look.indent;
	const outside = isListedByStyle(document, block)
		? withProperty(own, listProperty("0", 0))
		: withoutProperties(own, "w:numPr");
	const plain = { ...block, element: paragraphWith({}, outside, []) };
	const { indent } = document.looks.paragraph(plain).look;
	const stays = indent.left === left && indent.firstLine === 0;
	return stays ? outside : withIndent(outside, { left, firstLine: 0 });
}

/** A paragraph's properties without its List Paragraph style, which only gives it an indent. */
function withoutListStyle(document: OpenDocument, block: ParagraphBlock): XmlElement {
	const own = propertiesIn(block.element);
	const isListed = document.looks.paragraph(block).style === "List Paragraph";
	return isListed ? withoutProperties(own, "w:pStyle", "w:ind") : own;
}

/**
 * What Backspace at the start of a paragraph takes from it before it joins the one above: its
 * bullet or number, then its first line's indent, then its left one. Undefined when it has none.
 */
export function loosenParagraph(document: OpenDocument, block: ParagraphBlock): Change | undefined {
	const { list, look, style } = document.looks.paragraph(block);
	const own = propertiesIn(block.element);
	if (list !== undefined) return changeProperties(document, block, withoutList(document, block));
	const { left, firstLine } = look.indent;
	if (firstLine !== 0) {
		return changeProperties(document, block, withIndent(own, { firstLine: 0 }));
	}
	if (left <= 0) return undefined;
	if (style === "List Paragraph") {
		return changeProperties(document, block, withoutListStyle(document, block));
	}
	const stop = movedOut(left, document.defaultTab);
	return changeProperties(document, block, withIndent(own, { left: stop }));
}

/** A list item's properties once it is in no list, back in Normal where it was in List Paragraph and without the list's indents. */
export function outsideList(document: OpenDocument, block: ParagraphBlock): XmlElement {
	const own = withListIndent(withoutListStyle(document, block));
	return isListedByStyle(document, block)
		? withProperty(own, listProperty("0", 0))
		: withoutProperties(own, "w:numPr");
}

/** What Enter in an empty list item does: it moves the item a level out, and on the first level it ends the list. */
export function leaveLevel(document: OpenDocument, block: ParagraphBlock): Change {
	const { list } = document.looks.paragraph(block);
	const isBelow = list !== undefined && list.level > 0;
	const next = isBelow
		? withLevelMoved(propertiesIn(block.element), list, -1)
		: outsideList(document, block);
	return changeProperties(document, block, next);
}

/** What Tab at the start of a paragraph does: a list item goes down a level, other text is indented. */
export function indentParagraph(document: OpenDocument, block: ParagraphBlock): Change {
	const own = propertiesIn(block.element);
	const { list, look } = document.looks.paragraph(block);
	if (list !== undefined) {
		return changeProperties(document, block, withLevelMoved(own, list, 1));
	}
	const { left, firstLine } = look.indent;
	const stop = movedIn(left, document.defaultTab);
	const indent = firstLine === 0 ? { firstLine: stop - left } : { left: stop };
	return changeProperties(document, block, withIndent(own, indent));
}

/** An element without `target`, and without the elements that held nothing else. */
function without(parent: XmlElement, target: XmlElement): XmlElement | undefined {
	const children = childElements(parent);
	const at = children.findIndex((child) => child === target || contains(child, target));
	const child = children[at];
	if (child === undefined) return parent;
	const rest = child === target ? undefined : without(child, target);
	const kept = children.flatMap((each, index) => (index === at ? (rest ?? []) : each));
	const isBare = kept.every((each) => ["w:rPr", "mc:Fallback"].includes(each.name));
	return isBare && parent.name !== "w:p" ? undefined : withChildren(parent, kept);
}

function contains(parent: XmlElement, target: XmlElement): boolean {
	return childElements(parent).some((child) => child === target || contains(child, target));
}

/** Deletes an object, `target` being the element that draws it, and puts the cursor at its anchor. While changes are tracked, one in line stays as deleted text does. */
export function deleteObject(
	document: OpenDocument,
	{ paragraph, offset, drawing }: AnchoredDrawing,
	target: XmlElement,
): Change {
	const { story, element: before, number } = paragraph;
	const isCharacter = drawing.wrapping === "in-line" && drawing.element === target;
	if (isCharacter && currentStamp() !== undefined) {
		const place = { in: story.where, paragraph: number, start: offset };
		return replaceRange(document, { ...place, to: number, end: offset + 1 }, "");
	}
	const after = without(before, target) ?? before;
	return {
		pack: withBlocksReplaced(document, story, new Map([[before, [after]]])),
		selection: cursorAt({ in: story.where, paragraph: number, offset }),
	};
}
