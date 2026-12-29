import type { PressRange } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { styleNamed, withStyle } from "./apply-style.ts";
import { type Change, replaceRange, withHeadersKept } from "./edit-text.ts";
import { ensureBuiltInStyle } from "./ensure-built-in-style.ts";
import { bodyHeadings, type Heading, type HeadingPart, headingPart } from "./headings.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { type OfficePackage, withPart } from "./package.ts";
import { lengthOf, paragraphIn, storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { cutsField, paragraphsSorted } from "./sort-paragraphs.ts";
import { type Block, type ParagraphBlock, replaceBlocks } from "./stories.ts";
import { wholePart } from "./text-parts.ts";
import { insertedParagraphs } from "./tracked-text.ts";
import { isTracking } from "./tracking.ts";
import { element, type XmlElement } from "./xml.ts";

// Changes to the headings of the body together with the text, tables and lower headings under them.

/** The lowest level that a heading has. */
export const LAST_LEVEL = 9;

/** The level of text that is no heading, whose style is Normal. */
export const BODY_TEXT = 0;

/** Where something goes that is put at a heading: before it, or after all that is under it. */
export type HeadingSide = "before" | "after";

function isParagraph(block: Block): block is ParagraphBlock {
	return block.kind === "paragraph";
}

function startOf({ number }: ParagraphBlock) {
	return cursorAt({ in: null, paragraph: number, offset: 0 });
}

/** The heading that follows a part, or undefined at the end of the document. */
function paragraphAfter({ body }: OpenDocument, part: HeadingPart): ParagraphBlock | undefined {
	const last = part.at(-1) ?? part[0];
	return body.blocks.slice(body.blocks.indexOf(last) + 1).find(isParagraph);
}

/** All of a heading's part as a range. One that ends in a table goes on to the start of the next heading, as text is selected from paragraph to paragraph. */
export function headingRange(document: OpenDocument, { paragraph }: Heading): PressRange {
	const part = headingPart(document, paragraph);
	const start = { in: null, paragraph: paragraph.number, start: 0 };
	const last = part.at(-1);
	const next = paragraphAfter(document, part);
	if (last?.kind === "table" && next !== undefined) return { ...start, to: next.number, end: 0 };
	const end = part.findLast(isParagraph) ?? paragraph;
	return { ...start, to: end.number, end: lengthOf(end) };
}

/** Checks that no field runs on past the end of a part, as it would be cut in two. */
function checkFields(part: HeadingPart): void {
	if (cutsField(part)) throw new Error(t("problem.heading-field"));
}

function withBodyBlocks(
	{ pack, body }: OpenDocument,
	changes: ReadonlyMap<XmlElement, readonly XmlElement[]>,
): OfficePackage {
	return withPart(pack, body.part, replaceBlocks(body, changes));
}

/** The blocks of a text from one index up to another, or undefined where they do not start with a paragraph. */
function unitBetween(blocks: readonly Block[], from: number, to: number): HeadingPart | undefined {
	const [first, ...others] = blocks.slice(from, to);
	return first?.kind === "paragraph" ? [first, ...others] : undefined;
}

/** Moves a heading's part to another heading, the cursor at its start. Undefined where that leaves it in its place. */
export function headingMoved(
	document: OpenDocument,
	{ paragraph }: Heading,
	to: Heading,
	side: HeadingSide,
): Change | undefined {
	const { blocks } = document.body;
	const part = headingPart(document, paragraph);
	const target = headingPart(document, to.paragraph);
	const start = blocks.indexOf(paragraph);
	const end = start + part.length;
	const at = blocks.indexOf(to.paragraph) + (side === "after" ? target.length : 0);
	if (at >= start && at <= end) return undefined;
	const passed = at < start ? unitBetween(blocks, at, start) : unitBetween(blocks, end, at);
	if (passed === undefined) return undefined;
	checkFields(part);
	const units = at < start ? [passed, part] : [part, passed];
	return paragraphsSorted(document, units, { order: [1, 0], selected: startOf(paragraph) });
}

/** Deletes a heading's part as text, which stays as deleted while changes are tracked. */
function partDeletedAsText(document: OpenDocument, heading: Heading): Change {
	const next = paragraphAfter(document, headingPart(document, heading.paragraph));
	const range = headingRange(document, heading);
	const whole = next === undefined ? range : { ...range, to: next.number, end: 0 };
	return replaceRange(document, whole, "");
}

/** Where the cursor goes once the text from a paragraph on is gone: to what follows it, or else to the end of the document. */
function placeAfterDeleting(pack: OfficePackage, number: number) {
	const { body } = openDocument(pack);
	if (number <= body.paragraphs.length) return startOf(paragraphIn(body, number));
	const last = paragraphIn(body, body.paragraphs.length);
	return cursorAt({ in: null, paragraph: last.number, offset: lengthOf(last) });
}

/** Deletes a heading's part. The document goes on ending in a paragraph. */
export function headingDeleted(before: OpenDocument, heading: Heading): Change {
	const { number } = heading.paragraph;
	checkFields(headingPart(before, heading.paragraph));
	if (isTracking()) return partDeletedAsText(before, heading);
	const document = withHeadersKept(before, headingRange(before, heading));
	const part = headingPart(document, paragraphIn(document.body, number));
	const left = document.body.blocks.filter((block) => !part.includes(block));
	const changes = new Map<XmlElement, XmlElement[]>(part.map((block) => [block.element, []]));
	if (left.at(-1)?.kind !== "paragraph") changes.set(part[0].element, [element("w:p")]);
	const pack = withBodyBlocks(document, changes);
	return { pack, selection: placeAfterDeleting(pack, number) };
}

/** Adds an empty heading of a level at another one, with the cursor in it. */
export function headingAdded(
	document: OpenDocument,
	{ paragraph }: Heading,
	{ side, level }: { readonly side: HeadingSide; readonly level: number },
): Change {
	const part = headingPart(document, paragraph);
	const { pack, id } = ensureBuiltInStyle(document, headingStyle(level));
	const style = element("w:pStyle", { "w:val": id });
	const added = insertedParagraphs([element("w:p", {}, [element("w:pPr", {}, [style])])]);
	const beside = side === "before" ? paragraph : (part.at(-1) ?? paragraph);
	const own = beside.element;
	const placed = side === "before" ? [...added, own] : [own, ...added];
	const passed = side === "before" ? 0 : part.filter(isParagraph).length;
	return {
		pack: withBodyBlocks({ ...document, pack }, new Map([[own, placed]])),
		selection: cursorAt({ in: null, paragraph: paragraph.number + passed, offset: 0 }),
	};
}

function headingStyle(level: number): string {
	return level === BODY_TEXT ? "Normal" : `Heading ${level}`;
}

/** Puts paragraphs in the styles of their new levels, each of them told by its level, or BODY_TEXT. */
export function paragraphsLevelled(
	document: OpenDocument,
	levels: ReadonlyMap<ParagraphBlock, number>,
): OfficePackage {
	const byLevel = Map.groupBy(levels.keys(), (block) => levels.get(block) ?? BODY_TEXT);
	return [...byLevel].reduce((pack, [level, blocks]) => {
		const changed = openDocument(pack);
		const parts = blocks.map(({ story, number }) =>
			wholePart(paragraphIn(storyAt(changed, story.where), number)),
		);
		return withStyle(changed, parts, styleNamed(headingStyle(level)));
	}, document.pack);
}

/** Moves a heading and those under it some levels down, or up with a negative number, each into the style of its new level. Undefined where one has no such level. */
export function headingsLevelled(
	document: OpenDocument,
	{ paragraph }: Heading,
	by: number,
): OfficePackage | undefined {
	const part = headingPart(document, paragraph);
	const headings = bodyHeadings(document).filter((heading) => part.includes(heading.paragraph));
	const levels = new Map(headings.map((each) => [each.paragraph, each.level + by]));
	const hasNoLevel = [...levels.values()].some((level) => level < 1 || level > LAST_LEVEL);
	return hasNoLevel ? undefined : paragraphsLevelled(document, levels);
}
