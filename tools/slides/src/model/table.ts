import type { SlidesTableStyleOptions } from "@openware/tool-sdk/headless";
import { type Bevel, readBevel } from "./bevel.ts";
import type { DrawingContext } from "./colour.ts";
import { type DrawnFill, NO_FILL, ownFill } from "./fill.ts";
import { type DrawnLine, readLine } from "./line.ts";
import { readTableStyle, type Side, type TableStyle } from "./table-style.ts";
import { type DrawnText, readText } from "./text.ts";
import { pointsOf } from "./units.ts";
import {
	booleanAttribute,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	type XmlElement,
} from "./xml.ts";

/** A cell of a table, by its row and grid column, each counting from 1. */
export interface CellPosition {
	readonly row: number;
	readonly column: number;
}

/** Where a table is edited. */
export interface CellSelection {
	/** The cell that holds the text cursor. */
	readonly cursor: CellPosition;
	/** The corner across from it of the selected block of cells, or undefined while only the cursor is in a cell. */
	readonly to?: CellPosition | undefined;
}

/** A cell of a table as the state tells it, with what drawing and changing it takes. Lengths are points. */
export interface DrawnCell extends CellPosition {
	/** Its a:tc. */
	readonly source: XmlElement;
	/** The size of the columns and rows it spans. */
	readonly width: number;
	readonly height: number;
	readonly rowSpan: number;
	readonly columnSpan: number;
	/** Whether a merged cell above or before it covers it, so that it shows nothing. */
	readonly isCovered: boolean;
	readonly text: DrawnText;
	readonly fill: DrawnFill;
	readonly borders: Readonly<Record<Side, DrawnLine>>;
	/** Its lines from corner to corner: down from the top left, and up from the bottom left. */
	readonly diagonals: Readonly<Record<"down" | "up", DrawnLine>>;
	readonly bevel: Bevel | null;
}

/** What a table holds. Lengths are points. */
export interface DrawnTable {
	readonly columns: readonly number[];
	readonly rows: readonly number[];
	/** Its cells row by row, with those that merged cells cover. */
	readonly cells: readonly (readonly DrawnCell[])[];
	/** Its style as Table Styles names it. */
	readonly style: string;
	readonly options: SlidesTableStyleOptions;
	/** What its style fills it with behind its cells. */
	readonly background: DrawnFill;
	/** The a:effectLst of its shadow and reflection, its own or its style's. */
	readonly effects: XmlElement | undefined;
}

/** What gives a table the formatting it has not of its own. */
export interface TableSources {
	readonly context: DrawingContext;
	/** The presentation's a:tblStyleLst. */
	readonly tableStyles: XmlElement | undefined;
	/** The list styles that apply to the text of every cell, the closest first. */
	readonly styles: readonly XmlElement[];
	readonly slideNumber: number;
}

/** A table being read: its columns, rows and cells as the file holds them, and its style. */
interface Reading {
	readonly columns: readonly number[];
	readonly rows: readonly number[];
	readonly cells: readonly (readonly XmlElement[])[];
	readonly style: TableStyle;
	readonly sources: TableSources;
}

/** A cell being read, at a place that counts from 0. */
interface CellReading {
	readonly source: XmlElement;
	readonly row: number;
	readonly column: number;
	readonly rowSpan: number;
	readonly columnSpan: number;
}

/** The element of a cell's own line on each side, and the side of the next cell that it lies on too. */
export const CELL_LINES: Readonly<
	Record<Side, { readonly name: string; readonly opposite: Side }>
> = {
	left: { name: "a:lnL", opposite: "right" },
	right: { name: "a:lnR", opposite: "left" },
	top: { name: "a:lnT", opposite: "bottom" },
	bottom: { name: "a:lnB", opposite: "top" },
};

/** The a:tbl that a graphic frame holds, or undefined for one that holds something else. */
export function tableElementOf(frame: XmlElement): XmlElement | undefined {
	return findChild(frame, "a:graphic/a:graphicData/a:tbl");
}

function sum(lengths: readonly number[]): number {
	return lengths.reduce((total, length) => total + length, 0);
}

function readOptions(properties: XmlElement | undefined): SlidesTableStyleOptions {
	const isOn = (name: string) => booleanAttribute(properties, name) ?? false;
	return {
		headerRow: isOn("firstRow"),
		totalRow: isOn("lastRow"),
		bandedRows: isOn("bandRow"),
		firstColumn: isOn("firstCol"),
		lastColumn: isOn("lastCol"),
		bandedColumns: isOn("bandCol"),
	};
}

/** The a:bodyPr that a cell's a:tcPr amounts to: its margins, and where and which way its text runs. */
function cellBody(properties: XmlElement | undefined): XmlElement {
	const { marL, marR, marT, marB, anchor, anchorCtr, vert } = properties?.attributes ?? {};
	return element("a:bodyPr", {
		lIns: marL,
		rIns: marR,
		tIns: marT,
		bIns: marB,
		anchor,
		anchorCtr,
		vert,
	});
}

/** The cell beside another one on a side, or undefined at the table's edge. */
function cellBeside(
	{ cells }: Reading,
	{ row, column, rowSpan, columnSpan }: CellReading,
	side: Side,
): CellReading | undefined {
	const places = {
		left: { row, column: column - 1 },
		right: { row, column: column + columnSpan },
		top: { row: row - 1, column },
		bottom: { row: row + rowSpan, column },
	};
	const place = places[side];
	const source = cells[place.row]?.[place.column];
	return source && { source, ...place, rowSpan: 1, columnSpan: 1 };
}

/** The line that a cell has of its own on a side, or undefined when it leaves that to the table's style. */
function ownLine(
	{ source }: CellReading,
	side: Side,
	{ context }: TableSources,
): DrawnLine | undefined {
	const line = findChild(source, `a:tcPr/${CELL_LINES[side].name}`);
	return ownFill(line, context) === undefined ? undefined : readLine(line, undefined, context);
}

/** The border on a side of a cell. The cell beside it shows the same one there. */
function readBorder(reading: Reading, cell: CellReading, side: Side): DrawnLine {
	const beside = cellBeside(reading, cell, side);
	const shared = beside === undefined ? [] : [{ cell: beside, side: CELL_LINES[side].opposite }];
	const both = [{ cell, side }, ...shared];
	// In the same order from both cells, so that they find the same line.
	const sides = side === "left" || side === "top" ? both.toReversed() : both;
	const own = sides.flatMap((each) => ownLine(each.cell, each.side, reading.sources) ?? []);
	const styled = sides
		.flatMap((each) => reading.style.at(each.cell).line(each.side) ?? [])
		.sort((one, other) => one.rank - other.rank);
	return own[0] ?? styled[0]?.line ?? readLine(undefined, undefined, reading.sources.context);
}

function readCell(reading: Reading, cell: CellReading): DrawnCell {
	const { source, row, column, rowSpan, columnSpan } = cell;
	const { context, styles, slideNumber } = reading.sources;
	const properties = findChild(source, "a:tcPr");
	const isCovered = ["hMerge", "vMerge"].some((name) => booleanAttribute(source, name) === true);
	const body = isCovered ? undefined : findChild(source, "a:txBody");
	const style = reading.style.at(cell);
	const diagonal = (name: string) => readLine(findChild(properties, name), undefined, context);
	const own = childrenNamed(body, "a:lstStyle");
	return {
		source,
		row: row + 1,
		column: column + 1,
		width: sum(reading.columns.slice(column, column + columnSpan)),
		height: sum(reading.rows.slice(row, row + rowSpan)),
		rowSpan,
		columnSpan,
		isCovered,
		text: readText(body, {
			colours: context,
			styles: [...own, ...style.texts, ...styles],
			bodies: [cellBody(properties)],
			slideNumber,
		}),
		fill: ownFill(properties, context) ?? style.fill ?? NO_FILL,
		borders: {
			left: readBorder(reading, cell, "left"),
			right: readBorder(reading, cell, "right"),
			top: readBorder(reading, cell, "top"),
			bottom: readBorder(reading, cell, "bottom"),
		},
		diagonals: { down: diagonal("a:lnTlToBr"), up: diagonal("a:lnBlToTr") },
		bevel: readBevel(findChild(properties, "a:cell3D/a:bevel")),
	};
}

/** How many rows or columns a cell spans, as an attribute of it tells. */
export function spanOf(cell: XmlElement, name: "rowSpan" | "gridSpan"): number {
	return Math.max(1, Math.trunc(numberAttribute(cell, name, 1)));
}

/** Reads the table that a graphic frame holds, or gives null for one that holds something else. */
export function readTable(frame: XmlElement, sources: TableSources): DrawnTable | null {
	const table = tableElementOf(frame);
	if (table === undefined) return null;
	const properties = findChild(table, "a:tblPr");
	const options = readOptions(properties);
	const columns = childrenNamed(findChild(table, "a:tblGrid"), "a:gridCol").map((column) =>
		pointsOf(numberAttribute(column, "w", 0)),
	);
	const rowElements = childrenNamed(table, "a:tr");
	const rows = rowElements.map((row) => pointsOf(numberAttribute(row, "h", 0)));
	const id = findChild(properties, "a:tableStyleId")?.children.join("").trim() ?? "";
	const { context, tableStyles: defined } = sources;
	const style = readTableStyle(
		id,
		{ rows: rows.length, columns: columns.length, options },
		{ defined, context },
	);
	const cells = rowElements.map((row) => childrenNamed(row, "a:tc").slice(0, columns.length));
	const reading: Reading = { columns, rows, cells, style, sources };
	const read = (source: XmlElement, row: number, column: number) =>
		readCell(reading, {
			source,
			row,
			column,
			rowSpan: spanOf(source, "rowSpan"),
			columnSpan: spanOf(source, "gridSpan"),
		});
	return {
		columns,
		rows,
		cells: cells.map((row, at) => row.map((cell, column) => read(cell, at, column))),
		style: style.name,
		options,
		background: style.background,
		effects: findChild(properties, "a:effectLst") ?? style.effects,
	};
}
