import type { PressCellIn, PressIn, PressPlace, PressRange } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { wholeNumber } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { cellWithText } from "./grid-cells.ts";
import { readInline } from "./inline.ts";
import type { OpenDocument } from "./open-document.ts";
import type { Block, ParagraphBlock, Story, TableBlock } from "./stories.ts";

/** Which text something is in, or null for the body. */
export type Where = PressIn | null;

/** How deep a place's `in` may name texts inside one another. */
const MOST_NESTED = 24;

/** Whether two values of `in` name the same text. */
export function sameWhere(one: unknown, other: unknown, depth = 0): boolean {
	if (one === other) return true;
	if (typeof one !== "object" || typeof other !== "object") return false;
	if (one === null || other === null || depth > MOST_NESTED) return false;
	const mine = new Map<string, unknown>(Object.entries(one));
	const theirs = new Map<string, unknown>(Object.entries(other));
	return (
		mine.size === theirs.size &&
		[...mine].every(([key, value]) => sameWhere(value, theirs.get(key), depth + 1))
	);
}

/** Whether a text is a cell of a table. */
export function isCell(where: Where): where is Extract<PressIn, { table: number }> {
	return where !== null && "table" in where;
}

/** Whether a text is the body or a cell of one of its tables, however deep. */
export function isInBody(where: Where): boolean {
	return where === null || (isCell(where) && isInBody(where.in ?? null));
}

/** The object that a text, or the table it is a cell of, is in, or undefined for any other. */
export function objectAround(where: Where): string | undefined {
	if (where === null) return undefined;
	if (isCell(where)) return objectAround(where.in ?? null);
	return "object" in where ? where.object : undefined;
}

/** The text of the cell that a table, a row and a column name, in a row that a merged cell goes on in that one's. Throws when there is none. */
function cellNamed({ tables }: Story, given: Arguments): Story {
	const number = wholeNumber(given, "table");
	const table = tables[number - 1];
	if (table === undefined) throw new Error(t("problem.no-table", { number }));
	const found = cellWithText(table, wholeNumber(given, "row"), wholeNumber(given, "column"));
	if (found === undefined) throw new Error(t("problem.no-text"));
	return found.cell.story;
}

/** The text that `in` names, however it was given. Throws when the document has none there. */
function findStory(document: OpenDocument, where: unknown, depth = 0): Story {
	if (where === undefined || where === null) return document.body;
	if (typeof where !== "object" || depth > MOST_NESTED) throw new Error(t("problem.no-text"));
	const given: Arguments = { ...where };
	if (given.table === undefined) {
		const found = document.stories.find((story) => sameWhere(story.where, where));
		if (found === undefined) throw new Error(t("problem.no-text"));
		return found;
	}
	return cellNamed(findStory(document, given.in, depth + 1), given);
}

/** The text a place is in. Throws when the document has none there. */
export function storyAt(document: OpenDocument, where: Where): Story {
	return findStory(document, where);
}

/** The text that a command's argument `in` names, the body when it is left out. Throws when the document has none there. */
export function storyArgument(document: OpenDocument, where: unknown): Story {
	return findStory(document, where);
}

/** The table that a cell is in. */
export function tableAround(
	document: OpenDocument,
	{ in: around, table }: PressCellIn,
): TableBlock {
	const found = storyAt(document, around ?? null).tables[table - 1];
	if (found === undefined) throw new Error("The cell is in no table");
	return found;
}

/** The cells around a text and the text itself where it is one, the outermost first. */
function cellsAround(where: Where): PressCellIn[] {
	return isCell(where) ? [...cellsAround(where.in ?? null), where] : [];
}

/** The two cells of one table that hold two texts, or undefined when no table has them in different cells. */
export function cellsApart(
	one: Where,
	other: Where,
): readonly [PressCellIn, PressCellIn] | undefined {
	const others = cellsAround(other);
	const mine = cellsAround(one);
	const at = mine.findIndex((cell, index) => !sameWhere(cell, others[index]));
	const [from, to] = [mine[at], others[at]];
	if (from === undefined || to === undefined || from.table !== to.table) return undefined;
	return sameWhere(from.in, to.in) ? [from, to] : undefined;
}

export function lengthOf(paragraph: ParagraphBlock): number {
	return readInline(paragraph.element).text.length;
}

/** The paragraph with a number in a text. Throws when it has none. */
export function paragraphIn(story: Story, number: number): ParagraphBlock {
	const paragraph = story.paragraphs[number - 1];
	if (paragraph === undefined) throw new Error(t("problem.no-paragraph", { number }));
	return paragraph;
}

/** The blocks of a text from one of its paragraphs to a later one or the same. */
export function blocksBetween(
	story: Story,
	{ paragraph, to }: Pick<PressRange, "paragraph" | "to">,
): Block[] {
	const { blocks } = story;
	const first = blocks.indexOf(paragraphIn(story, paragraph));
	return blocks.slice(first, blocks.indexOf(paragraphIn(story, to)) + 1);
}

/** All of a text, which ends in a paragraph. */
export function wholeRange(story: Story): PressRange {
	const { length } = story.paragraphs;
	const end = lengthOf(paragraphIn(story, length));
	return { in: story.where, paragraph: 1, start: 0, to: length, end };
}

/** The paragraph a place is in. */
export function paragraphAt(document: OpenDocument, place: PressPlace): ParagraphBlock {
	return paragraphIn(storyAt(document, place.in), place.paragraph);
}

/** Checks that a paragraph holds an offset, and returns it. */
function checkOffset(paragraph: ParagraphBlock, offset: number): number {
	const characters = lengthOf(paragraph);
	if (offset < 0) throw new Error(t("problem.negative-offset"));
	if (offset > characters) {
		throw new Error(t("problem.short-paragraph", { number: paragraph.number, characters }));
	}
	return offset;
}

function numberOr(args: Arguments, name: string, usual: number): number {
	return args[name] === undefined ? usual : wholeNumber(args, name);
}

/** The place that a command's paragraph, offset and in name, each left out as `usual` has it. */
export function placeArgument(
	document: OpenDocument,
	args: Arguments,
	usual: PressPlace = { in: null, paragraph: 1, offset: 0 },
): PressPlace {
	const story = findStory(document, args.in === undefined ? usual.in : args.in);
	const isUsual = args.in === undefined && args.paragraph === undefined;
	const number = numberOr(args, "paragraph", isUsual ? usual.paragraph : 1);
	const paragraph = paragraphIn(story, number);
	const offset = checkOffset(paragraph, numberOr(args, "offset", isUsual ? usual.offset : 0));
	return { in: story.where, paragraph: number, offset };
}

/** The range that text.select's arguments name, its end before its start when they are so given. */
export function rangeArgument(document: OpenDocument, args: Arguments): PressRange {
	const story = findStory(document, args.in);
	const paragraph = numberOr(args, "paragraph", 1);
	const first = paragraphIn(story, paragraph);
	const start = checkOffset(first, numberOr(args, "start", 0));
	const to = numberOr(args, "to", paragraph);
	const last = paragraphIn(story, to);
	const end = checkOffset(last, numberOr(args, "end", lengthOf(last)));
	return { in: story.where, paragraph, start, to, end };
}
