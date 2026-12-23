import { pdfSummary } from "@openware/e2e/documents";
import { expect } from "vitest";
import type {
	HeadlessFile,
	PressCell,
	PressCellIn,
	PressTableBorder,
} from "../../../packages/tool-sdk/src/headless/index.ts";
import type { Random } from "../../harness/seed.ts";
import {
	type Docx,
	type DocxCell,
	type DocxTable,
	expectNear,
	find,
	isOn,
	type MadeReport,
	makeDocument,
	newDocument,
	numberAt,
	openFile,
	type Press,
	place,
	TOLERANCE,
	tableAt,
	tableTexts,
	word,
	writeDocx,
	type XmlElement,
} from "./support.ts";

// What the tests of tables share (press.tables to press.quick-tables): a new or a made document
// with the cursor in its table, the sizes and borders the state gives, and what a saved w:tbl says
// however it says it: in attributes or in w:tblLook's bits, on the cell, the table or its style.

/** The width between the margins of an A4 page, and a column of a 3 x 3 table that fills it. */
export const TEXT_WIDTH = 451.3;
export const THIRD = TEXT_WIDTH / 3;
/** The left and the top margin, where a table at the start of a page begins. */
export const MARGIN = 72;

// Sessions and selections

/** A cell of a body table, Table 1 unless given, as text.place's `in` names it. */
export function cell(row: number, column: number, table = 1): PressCellIn {
	return { table, row, column };
}

/** Puts the cursor at the start of a cell of Table 1. */
export async function placeInCell(tool: Press, row: number, column: number): Promise<void> {
	await place(tool, 1, 0, cell(row, column));
}

/** A new document with a table inserted at its start, the cursor in the first cell. */
export async function newTable(columns: number, rows: number): Promise<Press> {
	const tool = await newDocument();
	await tool.run("table.insert", { columns, rows });
	return tool;
}

/** A made document like report.docx, open with the cursor in a cell of Table 1. */
export async function reportInCell(
	values: Random,
	row = 1,
	column = 1,
): Promise<{ tool: Press; report: MadeReport }> {
	const report = makeDocument(values);
	const tool = await openFile(report.file);
	await placeInCell(tool, row, column);
	return { tool, report };
}

/** Every cell from one row and column to another, row by row. */
export function block(rows: [number, number], columns: [number, number]): PressCellIn[] {
	const span = ([from, to]: [number, number]) =>
		Array.from({ length: to - from + 1 }, (_, index) => from + index);
	return span(rows).flatMap((row) => span(columns).map((column) => cell(row, column)));
}

/** Expects exactly these cells to be selected. */
export function expectCells(tool: Press, cells: readonly PressCellIn[]): void {
	expect(tool.state().selection.cells, "the selected cells").toEqual(cells);
}

/** The cell the cursor is in, or undefined outside a table. */
export function cursorCell(tool: Press): PressCellIn | undefined {
	const where = tool.state().selection.cursor?.in ?? undefined;
	return where !== undefined && "table" in where ? where : undefined;
}

/** `tool` with `prepare` run before a dialog is asked for, so that each command of a feature is asked with the selection its dialog needs. */
export function prepared(tool: Press, prepare: (command: string) => Promise<unknown>): Press {
	return {
		open: (files) => tool.open(files),
		run: async (command, args) => {
			if (command === "dialog.settings") await prepare(String(args?.command));
			return await tool.run(command, args);
		},
		state: () => tool.state(),
		save: (options) => tool.save(options),
		commands: () => tool.commands(),
	};
}

/** #RRGGBB drawn from the seed. */
export function anyColour(values: Random): string {
	const channel = () => values.int(16, 239).toString(16).padStart(2, "0");
	return `#${channel()}${channel()}${channel()}`.toUpperCase();
}

/** Texts row by row with the columns as rows. */
export function turned(texts: readonly (readonly string[])[]): string[][] {
	return (texts[0] ?? []).map((_, column) => texts.map((row) => row[column] ?? ""));
}

/** The texts of Table 1, or another. */
export function textsOf(tool: Press, table = 1): string[][] {
	return tableTexts(tableAt(tool, table));
}

/** The cell at a place of a body table, as the state gives it. */
export function shownCell(tool: Press, at: PressCellIn): PressCell {
	const found = tableAt(tool, at.table).rows[at.row - 1]?.cells[at.column - 1];
	if (found === undefined) throw new Error(`The table has no cell ${at.row}, ${at.column}`);
	return found;
}

/** The cell at a place of a body table of a saved file. */
export function savedCell(docx: Docx, at: PressCellIn): DocxCell {
	const found = tableAt(docx, at.table).rows[at.row - 1]?.cells[at.column - 1];
	if (found === undefined) throw new Error(`The saved table has no cell ${at.row}, ${at.column}`);
	return found;
}

// Sizes

/** The widths of a row's cells, row 1 unless given. */
export function widths(tool: Press, row = 1): number[] {
	return (tableAt(tool, 1).rows[row - 1]?.cells ?? []).map((each) => each.width);
}

/** The height of each row of Table 1. */
export function heights(tool: Press): number[] {
	return tableAt(tool, 1).rows.map((row) => row.height);
}

export const sum = (numbers: readonly number[]): number =>
	numbers.reduce((total, each) => total + each, 0);

/** Expects as many lengths as expected, each within `tolerance`. */
export function expectLengths(
	actual: readonly (number | undefined)[],
	expected: readonly number[],
	label: string,
	tolerance: number = TOLERANCE.about,
): void {
	expect(actual, label).toHaveLength(expected.length);
	expected.forEach((length, index) => {
		expectNear(actual[index], length, tolerance, `${label} ${index + 1}`);
	});
}

// Exported pages

/** The text of each page of the document exported as a PDF, white space left out. */
export async function exportedPages(tool: Press): Promise<string[]> {
	const { pages } = await pdfSummary((await tool.save({ format: "pdf" })).bytes);
	return pages.map((page) => page.text.replace(/\s+/g, ""));
}

/** A document with a table far longer than a page: `head` in its first cell, and Row 2, Row 3 and so on under it, so that a page shows whether it holds rows. */
export function makeLongTable(
	values: Random,
	columns: number,
): { file: HeadlessFile; head: string; rows: number } {
	const head = word(values);
	const count = values.int(75, 90);
	const rest = Array.from({ length: columns - 1 }, () => "");
	const rows = Array.from({ length: count }, (_, index) => [
		index === 0 ? head : `Row ${index + 1}`,
		...rest,
	]);
	const name = `${word(values, [head]).toLowerCase()}.docx`;
	return { file: { name, bytes: writeDocx({ blocks: [{ rows }, ""] }) }, head, rows: count };
}

/** Expects every page that holds rows of makeLongTable's table, two at least, to hold its header row. */
export function expectRepeated(pages: readonly string[], head: string): void {
	const holding = pages.filter((page) => /Row\d/.test(page));
	expect(holding.length, "the pages that hold rows").toBeGreaterThan(1);
	holding.forEach((page, index) => {
		expect(page, `page ${index + 1} of the table`).toContain(head);
	});
}

// Saved tables

/** Points as twentieths of a point, within the spec's 0.1 pt. */
export function expectTwips(actual: number | undefined, points: number, label: string): void {
	expectNear(actual, points * 20, TOLERANCE.length * 20, label);
}

/** A saved row's w:trHeight, whose rule is not exact. */
export function expectAtLeast(table: DocxTable, row: number, points: number): void {
	const height = find(table.rows[row - 1]?.xml, "w:trPr/w:trHeight");
	expectTwips(numberAt(height, "w:val"), points, `row ${row}'s w:trHeight`);
	expect(height?.attributes["w:hRule"]).not.toBe("exact");
}

/** The width of a saved cell: its w:tcW, or without one in points the grid columns it spans. */
export function savedWidth(table: DocxTable, row: number, column: number): number {
	const cells = table.rows[row - 1]?.cells ?? [];
	const found = cells[column - 1];
	if (found === undefined) throw new Error(`The saved table has no cell ${row}, ${column}`);
	const before = sum(cells.slice(0, column - 1).map((each) => each.span));
	return found.width ?? sum(table.columns.slice(before, before + found.span));
}

/** The per cent of a saved table's w:tblW, written in fiftieths or as 50%, or undefined for a width of another type. */
export function savedPercent(table: DocxTable): number | undefined {
	const width = find(table.xml, "w:tblPr/w:tblW");
	const written = width?.attributes["w:w"] ?? "";
	if (written.endsWith("%")) return Number(written.slice(0, -1));
	return width?.attributes["w:type"] === "pct" ? Number(written) / 50 : undefined;
}

const LOOK = {
	"w:firstRow": 0x20,
	"w:lastRow": 0x40,
	"w:firstColumn": 0x80,
	"w:lastColumn": 0x100,
	"w:noHBand": 0x200,
	"w:noVBand": 0x400,
} as const;

/** What a saved table's w:tblLook switches on: its attributes, or for one it lacks the bit of w:val. */
export function savedLook(table: DocxTable): Record<keyof typeof LOOK, boolean> {
	const look = find(table.xml, "w:tblPr/w:tblLook")?.attributes ?? {};
	const bits = Number.parseInt(look["w:val"] ?? "0", 16);
	const entries = Object.entries(LOOK).map(([name, bit]) => {
		const written = look[name];
		return [
			name,
			written === undefined ? (bits & bit) !== 0 : ["1", "true", "on"].includes(written),
		];
	});
	return Object.fromEntries(entries);
}

/** The side of a w:tblCellMar or w:tcMar in twentieths of a point, undefined when it does not set it. */
export function savedMargin(
	margins: XmlElement | undefined,
	side: "top" | "bottom" | "left" | "right",
): number | undefined {
	const other = { left: "start", right: "end", top: "top", bottom: "bottom" }[side];
	return numberAt(find(margins, `w:${side}`) ?? find(margins, `w:${other}`), "w:w");
}

/** The fill of a saved cell's own w:shd: its theme colour's name such as accent2, or its RRGGBB, null when it has none. */
export function ownFill(saved: DocxCell | undefined): string | null {
	return fillOf(find(saved?.xml, "w:tcPr/w:shd"));
}

/** The fill of a w:shd: its theme colour's name, or its RRGGBB, null for none. */
export function fillOf(shading: XmlElement | undefined): string | null {
	const theme = shading?.attributes["w:themeFill"];
	if (theme !== undefined && theme !== "none") return theme;
	const fill = shading?.attributes["w:fill"] ?? "auto";
	return fill === "auto" ? null : fill.toUpperCase();
}

/** The fills of a saved table's cells of their own, row by row. */
export function ownFills(table: DocxTable): (string | null)[][] {
	return table.rows.map((row) => row.cells.map(ownFill));
}

export type Side = "top" | "bottom" | "left" | "right";

/** A border as a saved file writes it: w:val, w:sz in eighths of a point and w:color, or null for none. */
export interface SavedLine {
	readonly val: string;
	readonly size: number | undefined;
	readonly colour: string;
}

function lineOf(border: XmlElement | undefined): SavedLine | null {
	const val = border?.attributes["w:val"] ?? "none";
	if (val === "nil" || val === "none") return null;
	const colour = (border?.attributes["w:color"] ?? "auto").toUpperCase();
	return { val, size: numberAt(border, "w:sz"), colour };
}

/** A border of a cell of its own, such as w:tl2br, or null. */
export function ownLine(saved: DocxCell | undefined, name: string): SavedLine | null {
	return lineOf(find(saved?.xml, `w:tcPr/w:tcBorders/w:${name}`));
}

const OTHER_NAMES: Readonly<Record<string, string>> = { left: "start", right: "end" };
const side = (borders: XmlElement | undefined, name: string) =>
	find(borders, `w:${name}`) ?? find(borders, `w:${OTHER_NAMES[name] ?? name}`);

/** The border a table's style, or the nearest one it is based on that sets it, gives a side. */
function styleBorder(docx: Docx, id: string | null, name: string): XmlElement | undefined {
	const style = docx.styles.find((each) => each.id === id);
	if (style === undefined) return undefined;
	const base = find(style.xml, "w:basedOn")?.attributes["w:val"] ?? null;
	const own = side(find(style.xml, "w:tblPr/w:tblBorders"), name);
	return own ?? (base === id ? undefined : styleBorder(docx, base, name));
}

const BESIDE: Readonly<Record<Side, readonly [number, number, Side]>> = {
	top: [-1, 0, "bottom"],
	bottom: [1, 0, "top"],
	left: [0, -1, "right"],
	right: [0, 1, "left"],
};

/** The line a side of a cell of a saved table without merged cells shows: the cell's own, that of the cell beside it, the table's or its style's. The conditional parts of a style are left out. */
export function savedLine(docx: Docx, at: PressCellIn, name: Side): SavedLine | null {
	const table = tableAt(docx, at.table);
	const bordersOf = (row: number, column: number) =>
		find(table.rows[row - 1]?.cells[column - 1]?.xml, "w:tcPr/w:tcBorders");
	const [down, right, opposite] = BESIDE[name];
	const [row, column] = [at.row + down, at.column + right];
	const beside = table.rows[row - 1]?.cells[column - 1];
	const horizontal = name === "top" || name === "bottom" ? "insideH" : "insideV";
	const place = beside === undefined ? name : horizontal;
	return lineOf(
		side(bordersOf(at.row, at.column), name) ??
			side(bordersOf(row, column), opposite) ??
			side(find(table.xml, "w:tblPr/w:tblBorders"), place) ??
			styleBorder(docx, table.styleId, place),
	);
}

/** A saved row's switch such as w:tblHeader or w:cantSplit. */
export function rowSwitch(table: DocxTable, row: number, name: string): boolean {
	return isOn(find(table.rows[row - 1]?.xml, `w:trPr/${name}`));
}

// Borders of the state

/** A border in words, such as Single solid line, 0.5 pt, Automatic, or none. */
export function described(border: PressTableBorder | null | undefined): string {
	if (border === null || border === undefined) return "none";
	const { style, width, colour } = border;
	return `${style}, ${width} pt, ${colour.theme ?? colour.hex}`;
}

/** The line a pen draws at the start, and Table Grid's. */
export const PLAIN = "Single solid line, 0.5 pt, Automatic";

const SIDES = ["top", "bottom", "left", "right", "diagonalDown", "diagonalUp"] as const;

/** Each border of each cell of Table 1 in words, keyed as "2,3 bottom" by row, column and side. */
export function bordersOf(tool: Press): Record<string, string> {
	const entries = tableAt(tool, 1).rows.flatMap((row, index) =>
		row.cells.flatMap(({ borders }, column) =>
			SIDES.map((name) => [`${index + 1},${column + 1} ${name}`, described(borders[name])]),
		),
	);
	return Object.fromEntries(entries);
}

/** The pen in words, as `described` writes a border. */
export function penOf(tool: Press): string {
	const { style, weight, colour } = tool.state().tableTools.pen;
	return described({ style, width: weight, colour });
}
