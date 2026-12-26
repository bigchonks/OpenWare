import { t } from "../text.ts";
import { spanOf, tableElementOf } from "./table.ts";
import { emptyCell, withTable } from "./table-element.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { withoutText } from "./text-edit.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	withAttribute,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The most cells a change may leave a table with, so that drawing it stays quick. */
const MOST_CELLS = 10_000;

/** What an a:tbl may hold, in the order Office Open XML wants it. */
const ORDER = ["a:tblPr", "a:tblGrid", "a:tr"];

export type GridAxis = "rows" | "columns";

/** The element of a line of each axis, and the attribute of it that holds the line's length. */
const LINES = {
	rows: { name: "a:tr", length: "h" },
	columns: { name: "a:gridCol", length: "w" },
} as const;

/** A row or a column of a table: its a:tr or a:gridCol, and how high or wide it is in EMU. */
export interface GridLine {
	readonly source: XmlElement;
	readonly length: number;
}

/** Rows or columns beside each other. The first of a table is 0. */
export interface LineRange {
	readonly start: number;
	readonly size: number;
}

/** A block of places in a table. */
export type GridRegion = Readonly<Record<GridAxis, LineRange>>;

/** A cell that a table shows, with the rows and columns it spans. */
export interface GridCell extends GridRegion {
	/** Its a:tc. */
	readonly source: XmlElement;
}

/** A table as its rows and columns, and cells that cover each place of it once. */
export interface TableGrid extends Readonly<Record<GridAxis, readonly GridLine[]>> {
	readonly cells: readonly GridCell[];
}

/** The lines of a range, one by one. */
export function linesIn({ start, size }: LineRange): number[] {
	return Array.from({ length: size }, (_, index) => start + index);
}

/** The cell formatted as it is, without its text. */
export function emptiedCell(cell: XmlElement, slideNumber: number): XmlElement {
	return withTextBody(cell, withoutText(textBody(cell), slideNumber));
}

/** A new row or column, with nothing in its element yet. */
export function newLine(axis: GridAxis, length: number): GridLine {
	return { source: element(LINES[axis].name), length };
}

/** Throws when a table would have more cells than one may. */
function checkSize(rows: number, columns: number): void {
	if (rows * columns > MOST_CELLS) {
		throw new Error(t("problem.table-cells", { most: MOST_CELLS }));
	}
}

/** A grid with other rows or columns, whose cells still have to be fitted to them. Throws when they make too many cells. */
export function withLines(grid: TableGrid, axis: GridAxis, lines: readonly GridLine[]): TableGrid {
	const changed: TableGrid = { ...grid, [axis]: lines };
	checkSize(changed.rows.length, changed.columns.length);
	return changed;
}

// Reading

function readLines(axis: GridAxis, sources: readonly XmlElement[]): GridLine[] {
	return sources.map((source) => {
		const length = numberAttribute(source, LINES[axis].length, 0);
		return { source, length: Math.max(0, Math.round(length)) };
	});
}

/** How many lines a cell reaches over that gives its span as `most`: as many as are free for it. */
function reachOf(most: number, isFree: (step: number) => boolean): number {
	let size = 1;
	while (size < most && isFree(size)) size += 1;
	return size;
}

function isMerged(cell: XmlElement | undefined): boolean {
	return ["hMerge", "vMerge"].some((name) => booleanAttribute(cell, name) === true);
}

/** The rows and columns that the cell whose element is `source` spans from its first place, over places that `isFree` holds for. */
function regionOf(
	source: XmlElement,
	{ row, column }: { row: number; column: number },
	isFree: (row: number, column: number) => boolean,
): GridRegion {
	const across = reachOf(spanOf(source, "gridSpan"), (step) => isFree(row, column + step));
	const columns = { start: column, size: across };
	const down = reachOf(spanOf(source, "rowSpan"), (step) =>
		linesIn(columns).every((each) => isFree(row + step, each)),
	);
	return { rows: { start: row, size: down }, columns };
}

/** The cells of rows of places. A span reaches only over places that say they are merged, and stops at the table's edge. */
function readCells(places: readonly (readonly XmlElement[])[]): GridCell[] {
	const taken = new Set<XmlElement>();
	const isFree = (row: number, column: number) => {
		const place = places[row]?.[column];
		return place !== undefined && isMerged(place) && !taken.has(place);
	};
	const cellFrom = (source: XmlElement, row: number, column: number): GridCell[] => {
		if (taken.has(source)) return [];
		const region = regionOf(source, { row, column }, isFree);
		const covered = linesIn(region.rows).flatMap(
			(each) => places[each]?.slice(column, column + region.columns.size) ?? [],
		);
		for (const place of covered) taken.add(place);
		return [{ source, ...region }];
	};
	return places.flatMap((line, row) =>
		line.flatMap((source, column) => cellFrom(source, row, column)),
	);
}

/** Reads the grid of the table in a graphic frame. Throws when it has too many cells to change. */
export function readGrid(frame: XmlElement): TableGrid {
	const table = tableElementOf(frame);
	const rows = childrenNamed(table, "a:tr");
	const columns = childrenNamed(findChild(table, "a:tblGrid"), "a:gridCol");
	checkSize(rows.length, columns.length);
	const places = rows.map((row) => {
		const cells = childrenNamed(row, "a:tc");
		// A damaged file may give a row fewer cells than the table has columns.
		return columns.map((_, column) => cells[column] ?? emptyCell());
	});
	return {
		rows: readLines("rows", rows),
		columns: readLines("columns", columns),
		cells: readCells(places),
	};
}

// Writing

/** The a:tc at a place of a cell, `down` and `across` from its first one, which alone holds its text. */
function placeElement(
	{ source, rows, columns }: GridCell,
	{ down, across }: { down: number; across: number },
	slideNumber: number,
): XmlElement {
	const { rowSpan: _, gridSpan: _g, hMerge: _h, vMerge: _v, ...own } = source.attributes;
	const { attributes } = element(source.name, {
		...own,
		rowSpan: down === 0 && rows.size > 1 ? rows.size : undefined,
		gridSpan: across === 0 && columns.size > 1 ? columns.size : undefined,
		hMerge: across > 0 ? 1 : undefined,
		vMerge: down > 0 ? 1 : undefined,
	});
	const isFirst = down === 0 && across === 0;
	return { ...(isFirst ? source : emptiedCell(source, slideNumber)), attributes };
}

/** The a:tc elements of each row of a grid. */
function placesOf({ rows, cells }: TableGrid, slideNumber: number): XmlElement[][] {
	const lines = rows.map((): XmlElement[] => []);
	const places = cells.flatMap((cell) =>
		linesIn(cell.rows).flatMap((row, down) =>
			linesIn(cell.columns).map((column, across) => {
				return { row, column, source: placeElement(cell, { down, across }, slideNumber) };
			}),
		),
	);
	for (const { row, column, source } of places) {
		const line = lines[row];
		if (line !== undefined) line[column] = source;
	}
	return lines;
}

function lineElement(axis: GridAxis, { source, length }: GridLine): XmlElement {
	return withAttribute(source, LINES[axis].length, String(length));
}

/** A graphic frame with `grid` as its table, and as large as that. */
export function withGrid(frame: XmlElement, grid: TableGrid, slideNumber: number): XmlElement {
	const table = tableElementOf(frame);
	if (table === undefined) return frame;
	const places = placesOf(grid, slideNumber);
	const columns = grid.columns.map((column) => lineElement("columns", column));
	const rows = grid.rows.map((row, index) => {
		const others = childElements(row.source).filter(({ name }) => name !== "a:tc");
		return withChildren(lineElement("rows", row), [...(places[index] ?? []), ...others]);
	});
	const added = [element("a:tblGrid", {}, columns), ...rows];
	return withTable(
		frame,
		withElements(table, { order: ORDER, replaced: ["a:tblGrid", "a:tr"], added }),
	);
}
