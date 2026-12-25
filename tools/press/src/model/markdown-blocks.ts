import { type MarkdownLink, type MarkdownReferences, referenceKey } from "./markdown-spans.ts";
import { MOST_CELLS, MOST_COLUMNS } from "./table-limits.ts";

/** A list of a Markdown text. */
export interface MarkdownList {
	readonly isNumbered: boolean;
	/** The number of its first item. */
	readonly start: number;
	/** How deep it is in other lists, from 0. */
	readonly level: number;
	/** The list whose item it stands in. */
	readonly parent: MarkdownList | undefined;
}

export interface MarkdownParagraph {
	readonly kind: "paragraph";
	/** Its source without the marks of its kind, "\n" between its lines. */
	readonly source: string;
	/** Its level as a heading, 0 for none. */
	readonly heading: number;
	readonly isQuoted: boolean;
	/** Whether its text is code, which holds no marks. */
	readonly isCode: boolean;
	/** The list that it starts an item of. */
	readonly item: MarkdownList | undefined;
	/** How many lists it stands in. */
	readonly depth: number;
}

export type MarkdownAlign = "left" | "center" | "right" | undefined;

export interface MarkdownTable {
	readonly kind: "table";
	/** How each column is aligned. */
	readonly aligns: readonly MarkdownAlign[];
	/** The source of each cell, the header row first and every row with as many. */
	readonly rows: readonly (readonly string[])[];
}

/** A line across the text. */
interface MarkdownRule {
	readonly kind: "rule";
}

export type MarkdownBlock = MarkdownParagraph | MarkdownTable | MarkdownRule;

/** A Markdown text as its blocks and the links that they refer to. */
export interface MarkdownText {
	readonly blocks: readonly MarkdownBlock[];
	readonly references: MarkdownReferences;
}

/** What blocks stand in. */
interface Holder {
	readonly isQuoted: boolean;
	/** The innermost list. */
	readonly list: MarkdownList | undefined;
	/** How many quotes and lists there are around them. */
	readonly nesting: number;
}

/** Blocks read from some lines, and the line after them. */
interface Found {
	readonly blocks: readonly MarkdownBlock[];
	readonly end: number;
}

/** What starts an item of a list. */
interface Marker {
	/** What tells the items of one list from another's: the bullet, or what follows the number. */
	readonly sign: string;
	readonly number: number | undefined;
	/** How far in the text of the item starts. */
	readonly width: number;
	/** The rest of the line. */
	readonly rest: string;
}

/** The most quotes and lists in one another, as many as a list has levels. */
const MOST_NESTED = 9;
const TAB = 4;

const HEADING = /^ {0,3}(#{1,6})(?=[ \t]|$)/;
const UNDERLINE = /^ {0,3}(=+|-+)[ \t]*$/;
const RULE = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/;
const FENCE = /^( {0,3})(`{3,}(?=[^`]*$)|~{3,})/;
const QUOTE = /^ {0,3}>/;
const QUOTE_MARKS = /^(?: {0,3}> ?)+/;
const MARKER = /^( {0,3}(?:([-+*])|(\d{1,9})([.)])))([ \t]*)(.*)$/s;
/** An item that ends the paragraph above it: one with text, and a numbered one only as the first. */
const ITEM_AFTER_TEXT = /^ {0,3}(?:[-+*]|1[.)])[ \t]+\S/;
const DEFINITION =
	/^ {0,3}\[([^[\]^][^[\]]*)\]:[ \t]*(?:<([^<>]*)>|(\S+))(?:[ \t]+(?:"([^"]*)"|'([^']*)'))?[ \t]*$/;
const DELIMITERS = /^[ \t|:-]*-[ \t|:-]*$/;
const CELL = /((?:\\.|[^\\|])*)(?:\||\\?$)/g;

function isBlank(line: string): boolean {
	return line.trim() === "";
}

function indentOf(line: string): number {
	return line.length - line.trimStart().length;
}

/** A line with spaces in place of the tabs it starts with. */
function withoutTabs(line: string): string {
	return line.replace(/^[ \t]+/, (space) => {
		let width = 0;
		for (const each of space) width += each === "\t" ? TAB - (width % TAB) : 1;
		return " ".repeat(width);
	});
}

function startsBlock(line: string): boolean {
	return [HEADING, RULE, FENCE, QUOTE, ITEM_AFTER_TEXT].some((pattern) => pattern.test(line));
}

function markerOf(line: string): Marker | undefined {
	const [, lead = "", bullet, digits, after, space = "", rest = ""] = MARKER.exec(line) ?? [];
	const sign = bullet ?? after;
	if (sign === undefined || RULE.test(line) || (space === "" && rest !== "")) return undefined;
	const number = digits === undefined ? undefined : Number(digits);
	const isCode = rest !== "" && space.length > TAB;
	const gap = rest === "" || isCode ? 1 : space.length;
	return { sign, number, width: lead.length + gap, rest: isCode ? space.slice(1) + rest : rest };
}

/** Whether a line goes on with the paragraph that the line before it, in a quote or an item, is of. */
function goesOn(before: string, line: string): boolean {
	const isText = !isBlank(line) && !startsBlock(line) && markerOf(line) === undefined;
	return isText && !isBlank(before) && !startsBlock(before);
}

/** The cells that a table's row has in its source. */
function cellsOf(line: string): string[] {
	const inside = line.trim().replace(/^\|/, "");
	return [...inside.matchAll(CELL)].flatMap(([whole, text = ""]) =>
		whole === "" ? [] : [text.trim().replaceAll("\\|", "|")],
	);
}

function alignOf(delimiter: string): MarkdownAlign {
	const [starts, ends] = [delimiter.startsWith(":"), delimiter.endsWith(":")];
	if (starts && ends) return "center";
	if (ends) return "right";
	return starts ? "left" : undefined;
}

/** How the columns of the table that starts at a line are aligned, or undefined where none does. */
function columnsAt(lines: readonly string[], at: number): MarkdownAlign[] | undefined {
	const [header = "", delimiters = ""] = [lines[at], lines[at + 1]];
	if (!header.includes("|") || !DELIMITERS.test(delimiters)) return undefined;
	const columns = cellsOf(delimiters);
	const isTable =
		columns.length <= MOST_COLUMNS &&
		columns.every((each) => /^:?-+:?$/.test(each)) &&
		cellsOf(header).length === columns.length;
	return isTable ? columns.map(alignOf) : undefined;
}

/** The lines of an item without its marker and indent, and the line after them. */
function itemLines(lines: readonly string[], at: number, { width, rest }: Marker) {
	const inside = [rest];
	let end = at + 1;
	for (; end < lines.length; end += 1) {
		const line = lines[end] ?? "";
		const isIn = isBlank(line) || indentOf(line) >= width;
		if (!isIn && !goesOn(inside.at(-1) ?? "", line)) break;
		inside.push(isIn ? line.slice(width) : line);
	}
	return { inside, end };
}

/** The first line from `at` that is not blank. */
function filledFrom(lines: readonly string[], at: number): number {
	let filled = at;
	while (filled < lines.length && isBlank(lines[filled] ?? "")) filled += 1;
	return filled;
}

function readBlank(lines: readonly string[], at: number): Found | undefined {
	return isBlank(lines[at] ?? "") ? { blocks: [], end: at + 1 } : undefined;
}

function readRule(lines: readonly string[], at: number): Found | undefined {
	return RULE.test(lines[at] ?? "") ? { blocks: [{ kind: "rule" }], end: at + 1 } : undefined;
}

function paragraph(
	{ isQuoted, list }: Holder,
	source: string,
	kind: Partial<Pick<MarkdownParagraph, "heading" | "isCode" | "item">> = {},
): MarkdownParagraph {
	const depth = list === undefined ? 0 : list.level + 1;
	const plain = { heading: 0, isCode: false, item: undefined, ...kind };
	return { kind: "paragraph", source, isQuoted, depth, ...plain };
}

function readHeading(lines: readonly string[], at: number, holder: Holder): Found | undefined {
	const line = lines[at] ?? "";
	const [marks = "", { length: heading } = ""] = HEADING.exec(line) ?? [];
	if (heading === 0) return undefined;
	const text = line.slice(marks.length).trim();
	const source = text.replace(/(?:^|[ \t])#+$/, "").trimEnd();
	return { blocks: [paragraph(holder, source, { heading })], end: at + 1 };
}

/** Reads code between two fences, or up to the end of the lines where the second is missing. */
function readFenced(lines: readonly string[], at: number, holder: Holder): Found | undefined {
	const [, { length: indent } = "", fence] = FENCE.exec(lines[at] ?? "") ?? [];
	if (fence === undefined) return undefined;
	const closes = (line: string) => {
		const text = line.trim();
		return text.startsWith(fence) && text.replaceAll(fence.charAt(0), "") === "";
	};
	let end = at + 1;
	while (end < lines.length && !closes(lines[end] ?? "")) end += 1;
	const code = lines.slice(at + 1, end).map((line) => line.slice(Math.min(indent, indentOf(line))));
	return { blocks: [paragraph(holder, code.join("\n"), { isCode: true })], end: end + 1 };
}

/** Reads code that stands four spaces in. */
function readIndented(lines: readonly string[], at: number, holder: Holder): Found | undefined {
	if (indentOf(lines[at] ?? "") < TAB) return undefined;
	let end = at;
	for (let next = at; next < lines.length; next = filledFrom(lines, end)) {
		if (indentOf(lines[next] ?? "") < TAB) break;
		end = next + 1;
	}
	const code = lines.slice(at, end).map((line) => line.slice(TAB));
	return { blocks: [paragraph(holder, code.join("\n"), { isCode: true })], end };
}

function readTable(lines: readonly string[], at: number): Found | undefined {
	const aligns = columnsAt(lines, at);
	if (aligns === undefined) return undefined;
	const rows = [cellsOf(lines[at] ?? "")];
	const most = MOST_CELLS / aligns.length;
	let end = at + 2;
	for (; end < lines.length && rows.length < most; end += 1) {
		const line = lines[end] ?? "";
		if (isBlank(line) || startsBlock(line)) break;
		const cells = cellsOf(line);
		rows.push(aligns.map((_, column) => cells[column] ?? ""));
	}
	return { blocks: [{ kind: "table", aligns, rows }], end };
}

/** Reads a paragraph, or a heading with a line of = or - under it. */
function readParagraph(lines: readonly string[], at: number, holder: Holder): Found {
	let end = at + 1;
	let heading = 0;
	for (; end < lines.length; end += 1) {
		const line = lines[end] ?? "";
		const [, underline] = UNDERLINE.exec(line) ?? [];
		if (underline !== undefined) {
			heading = underline.startsWith("=") ? 1 : 2;
			break;
		}
		if (isBlank(line) || startsBlock(line) || columnsAt(lines, end) !== undefined) break;
	}
	const text = lines.slice(at, end).map((line) => line.trimStart());
	const source = text.join("\n").trimEnd();
	return { blocks: [paragraph(holder, source, { heading })], end: heading > 0 ? end + 1 : end };
}

/** Reads the blocks of a Markdown text, and of the quotes and lists in it. */
class BlockReader {
	readonly references = new Map<string, MarkdownLink>();

	read(lines: readonly string[], holder: Holder): MarkdownBlock[] {
		const blocks: MarkdownBlock[] = [];
		let at = 0;
		while (at < lines.length) {
			const found = this.next(lines, at, holder);
			for (const block of found.blocks) blocks.push(block);
			at = found.end;
		}
		return blocks;
	}

	private next(lines: readonly string[], at: number, holder: Holder): Found {
		const nested =
			holder.nesting < MOST_NESTED
				? (this.quote(lines, at, holder) ?? this.list(lines, at, holder))
				: undefined;
		return (
			nested ??
			readBlank(lines, at) ??
			readIndented(lines, at, holder) ??
			readFenced(lines, at, holder) ??
			readHeading(lines, at, holder) ??
			readRule(lines, at) ??
			readTable(lines, at) ??
			this.definition(lines, at) ??
			readParagraph(lines, at, holder)
		);
	}

	private quote(lines: readonly string[], at: number, holder: Holder): Found | undefined {
		if (!QUOTE.test(lines[at] ?? "")) return undefined;
		const inside: string[] = [];
		let end = at;
		for (; end < lines.length; end += 1) {
			const line = lines[end] ?? "";
			if (!QUOTE.test(line) && !goesOn(inside.at(-1) ?? "", line)) break;
			inside.push(line.replace(QUOTE_MARKS, ""));
		}
		const quoted = { ...holder, isQuoted: true, nesting: holder.nesting + 1 };
		return { blocks: this.read(inside, quoted), end };
	}

	private list(lines: readonly string[], at: number, holder: Holder): Found | undefined {
		const first = markerOf(lines[at] ?? "");
		if (first === undefined) return undefined;
		const list: MarkdownList = {
			isNumbered: first.number !== undefined,
			start: first.number ?? 1,
			level: holder.list === undefined ? 0 : holder.list.level + 1,
			parent: holder.list,
		};
		const blocks: MarkdownBlock[] = [];
		let end = at;
		let next = at;
		let marker: Marker | undefined = first;
		while (marker?.sign === first.sign) {
			const item = itemLines(lines, next, marker);
			for (const block of this.item(item.inside, list, holder)) blocks.push(block);
			end = item.end;
			next = filledFrom(lines, end);
			marker = markerOf(lines[next] ?? "");
		}
		return { blocks, end };
	}

	/** The blocks of an item, the first of which has its bullet or number. */
	private item(lines: readonly string[], list: MarkdownList, holder: Holder): MarkdownBlock[] {
		const inside = { ...holder, list, nesting: holder.nesting + 1 };
		const blocks = this.read(lines, inside);
		const [first, ...others] = blocks;
		if (first?.kind === "paragraph" && first.item === undefined) {
			return [{ ...first, item: list }, ...others];
		}
		return [paragraph(inside, "", { item: list }), ...blocks];
	}

	/** Notes where a reference leads, which shows nothing itself. */
	private definition(lines: readonly string[], at: number): Found | undefined {
		const found = DEFINITION.exec(lines[at] ?? "");
		if (found === null) return undefined;
		const [, name = "", quoted, plain = "", double, single] = found;
		const key = referenceKey(name);
		if (!this.references.has(key)) {
			this.references.set(key, { address: quoted ?? plain, title: double ?? single });
		}
		return { blocks: [], end: at + 1 };
	}
}

/** Reads a Markdown text whose lines end with "\n". HTML in it is text like any other. */
export function readMarkdown(text: string): MarkdownText {
	const reader = new BlockReader();
	const lines = text.split("\n").map(withoutTabs);
	const blocks = reader.read(lines, { isQuoted: false, list: undefined, nesting: 0 });
	return { blocks, references: reader.references };
}
