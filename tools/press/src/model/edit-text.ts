import type { PressRange } from "@openware/tool-sdk/headless";
import type { Edit } from "./document.ts";
import {
	plainProperties,
	propertiesFor,
	replaceStretch,
	splitSpans,
	textRuns,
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
import type { ParagraphData } from "./looks.ts";
import type { AnchoredDrawing, OpenDocument } from "./open-document.ts";
import { type OfficePackage, withPart } from "./package.ts";
import { lengthOf, paragraphIn, storyAt } from "./places.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { cursorAt } from "./selection.ts";
import { type ParagraphBlock, replaceBlocks, type Story } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The document's package and where the cursor goes. */
export type Change = Pick<Edit, "pack" | "selection">;

const NO_PROPERTIES = element("w:pPr");

function propertiesIn(paragraph: XmlElement): XmlElement {
	return findChild(paragraph, "w:pPr") ?? NO_PROPERTIES;
}

/** A paragraph with other properties and content; one that goes on with another's keeps no id of its own. */
function paragraphWith(
	attributes: XmlElement["attributes"],
	properties: XmlElement,
	content: readonly XmlElement[],
): XmlElement {
	const own = properties.children.length === 0 ? [] : [properties];
	return { name: "w:p", attributes, children: [...own, ...content] };
}

/** `properties` with the end of a section where `from` has one, and none where it does not. */
function withSectionOf(properties: XmlElement, from: XmlElement): XmlElement {
	const section = findChild(from, "w:sectPr");
	const without = withoutProperties(properties, "w:sectPr");
	return section === undefined ? without : withProperty(without, section);
}

function withBlocksReplaced(
	{ pack }: OpenDocument,
	story: Story,
	changes: ReadonlyMap<XmlElement, readonly XmlElement[]>,
): OfficePackage {
	return withPart(pack, story.part, replaceBlocks(story, changes));
}

/** The properties of the paragraph that Enter at the end of one starts. */
function followingProperties(properties: XmlElement, data: ParagraphData, document: OpenDocument) {
	const { styles } = document.looks;
	const next = styles.nextOf(data.styleId);
	if (next === data.styleId) return withoutProperties(properties, "w:pageBreakBefore");
	if (next === undefined || next === styles.paragraphDefault) return NO_PROPERTIES;
	return element("w:pPr", {}, [element("w:pStyle", { "w:val": next })]);
}

/** A paragraph's properties with a mark formatted as the text before it, so that typing goes on in that. */
function withMarkOf(properties: XmlElement, text: XmlElement | undefined): XmlElement {
	return text === undefined
		? withoutProperties(properties, "w:rPr")
		: withProperty(properties, text);
}

/** A stretch of text from one paragraph to a later one or the same. */
interface TextStretch extends Pick<PressRange, "start" | "end"> {
	readonly first: ParagraphBlock;
	readonly last: ParagraphBlock;
}

/** What is left of the first and the last paragraph of a stretch without the text in it. */
interface Ends {
	readonly first: ParagraphBlock;
	readonly last: ParagraphBlock;
	/** What stands before the stretch in the first one, and after it in the last one. */
	readonly before: readonly XmlElement[];
	readonly after: readonly XmlElement[];
}

function cutStretch({ first, last, start, end }: TextStretch): Ends {
	const { spans } = readInline(first.element);
	const to = first === last ? end : lengthOf(first);
	const left = replaceStretch(spans, { from: start, to }, []);
	if (first === last) {
		const [before, after] = splitAt(left, start);
		return { first, last, before, after };
	}
	const rest = replaceStretch(readInline(last.element).spans, { from: 0, to: end }, []);
	return { first, last, before: left, after: rest };
}

function splitAt(content: readonly XmlElement[], offset: number) {
	return splitSpans(readElements(content).spans, offset);
}

/** The paragraphs that take the place of a range's, with `lines` typed between what is left of them. */
function typedParagraphs(
	document: OpenDocument,
	ends: Ends,
	lines: readonly string[],
	runProperties: XmlElement | undefined,
): XmlElement[] {
	const { first, last, before, after } = ends;
	const own = propertiesIn(first.element);
	const ending = propertiesIn(last.element);
	const { attributes } = first.element;
	const runs = (line: string | undefined) => textRuns(line ?? "", runProperties);
	if (lines.length === 1) {
		const offset = readElements(before).text.length;
		const { spans } = readElements([...before, ...after]);
		const content = replaceStretch(spans, { from: offset, to: offset }, runs(lines[0]));
		const kept = offset === 0 && first !== last ? ending : withSectionOf(own, ending);
		return [paragraphWith(attributes, kept, content)];
	}
	const isAtEnd = readElements(after).text === "";
	const plain = withoutProperties(own, "w:sectPr", "w:pageBreakBefore");
	const data = document.looks.paragraph(first);
	const following = isAtEnd
		? followingProperties(withMarkOf(plain, runProperties), data, document)
		: plain;
	const middle = lines.slice(1, -1).map((line) => paragraphWith({}, { ...following }, runs(line)));
	return [
		paragraphWith(attributes, withoutProperties(own, "w:sectPr"), [...before, ...runs(lines[0])]),
		...middle,
		paragraphWith({}, withSectionOf(following, ending), [...runs(lines.at(-1)), ...after]),
	];
}

/** The formatting that text typed in place of a range takes. */
export function typingProperties(story: Story, range: PressRange): XmlElement | undefined {
	const { element: paragraph } = paragraphIn(story, range.paragraph);
	const inline = readInline(paragraph);
	if (inline.text === "") return plainProperties(findChild(propertiesIn(paragraph), "w:rPr"));
	const to = range.to === range.paragraph ? range.end : inline.text.length;
	return propertiesFor(inline, { from: range.start, to });
}

/** A paragraph with runs in place of a part of its text. */
function typedInside(
	{ first: { element: paragraph }, start, end }: TextStretch,
	runs: readonly XmlElement[],
): XmlElement {
	const { spans } = readInline(paragraph);
	const content = replaceStretch(spans, { from: start, to: end }, runs);
	return paragraphWith(paragraph.attributes, propertiesIn(paragraph), content);
}

/** The paragraphs that take the place of a stretch's once text is typed over it, each "\n" in that starting one. */
export function typedOver(
	document: OpenDocument,
	stretch: TextStretch,
	text: string,
	properties: XmlElement | undefined,
): XmlElement[] {
	const lines = text.split("\n");
	if (stretch.first === stretch.last && lines.length === 1) {
		return [typedInside(stretch, textRuns(text, properties))];
	}
	return typedParagraphs(document, cutStretch(stretch), lines, properties);
}

/** Types text in place of a range, each "\n" in it starting a paragraph, in the formatting `format` or else that beside it. */
export function replaceRange(
	before: OpenDocument,
	range: PressRange,
	text: string,
	format: XmlElement | null = null,
): Change {
	const document = keepShownHeaders(before, range);
	const story = storyAt(document, range.in);
	const first = paragraphIn(story, range.paragraph);
	const last = paragraphIn(story, range.to);
	const lines = text.split("\n");
	const properties = format === null ? typingProperties(story, range) : plainProperties(format);
	const { start: from, end } = range;
	const typed = typedOver(document, { first, last, start: from, end }, text, properties);
	const removed = story.blocks.slice(story.blocks.indexOf(first), story.blocks.indexOf(last) + 1);
	const changes = new Map<XmlElement, readonly XmlElement[]>(
		removed.map((block) => [block.element, block === first ? typed : []]),
	);
	const start = lines.length === 1 ? from : 0;
	return {
		pack: withBlocksReplaced(document, story, changes),
		selection: cursorAt({
			in: range.in,
			paragraph: range.paragraph + lines.length - 1,
			offset: start + (lines.at(-1)?.length ?? 0),
		}),
	};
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

/** Deletes an object, `target` being the element that draws it, and puts the cursor at its anchor. */
export function deleteObject(
	document: OpenDocument,
	{ paragraph, offset }: AnchoredDrawing,
	target: XmlElement,
): Change {
	const { story, element: before, number } = paragraph;
	const after = without(before, target) ?? before;
	return {
		pack: withBlocksReplaced(document, story, new Map([[before, [after]]])),
		selection: cursorAt({ in: story.where, paragraph: number, offset }),
	};
}
