import type { PressCellIn } from "@openware/tool-sdk/headless";
import { isCell } from "./places.ts";
import type { CellSelection } from "./selection.ts";
import type { TableBlock, TableCell } from "./stories.ts";
import { findChild, numberAttribute } from "./xml.ts";

/** What a selection of cells is made of: the cells between two corners, whole rows or columns, or the table. */
export const CELL_UNITS = ["cell", "row", "column", "table"] as const;

export type CellUnit = (typeof CELL_UNITS)[number];

/** The rows, from 0, and the columns of a table's grid that something covers, the last ones included. */
export interface GridArea {
	readonly top: number;
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
}

/** A cell with the columns of the grid that it covers in its row. */
export interface GridCell {
	readonly cell: TableCell;
	readonly left: number;
	readonly right: number;
}

/** How many columns or rows a step goes. */
export interface CellStep {
	readonly rows: -1 | 0 | 1;
	readonly columns: -1 | 0 | 1;
}

export type Grid = readonly (readonly GridCell[])[];

const grids = new WeakMap<TableBlock, Grid>();

/** The cells of each row with the columns that they cover. */
export function gridOf(table: TableBlock): Grid {
	const known = grids.get(table);
	if (known !== undefined) return known;
	const grid = table.rows.map(({ element, cells }) => {
		let left = numberAttribute(findChild(element, "w:trPr/w:gridBefore"), "w:val", 0);
		return cells.map((cell) => {
			const placed = { cell, left, right: left + cell.span - 1 };
			left += cell.span;
			return placed;
		});
	});
	grids.set(table, grid);
	return grid;
}

/** The cell of a row, from 0, that covers a column. */
export function cellOver(grid: Grid, row: number, column: number): GridCell | undefined {
	return grid[row]?.find(({ left, right }) => left <= column && column <= right);
}

/** The row, from 0, of the cell that holds the text of one merged down. */
function topRow(grid: Grid, row: number, column: number): number {
	let top = row;
	while (cellOver(grid, top, column)?.cell.continues) top -= 1;
	return top;
}

/** The last row, from 0, that a cell merged down goes on in. */
function bottomRow(grid: Grid, row: number, column: number): number {
	let bottom = row;
	while (cellOver(grid, bottom + 1, column)?.cell.continues) bottom += 1;
	return bottom;
}

function placeOf(found: GridCell | undefined): PressCellIn | undefined {
	const where = found?.cell.story.where ?? null;
	return isCell(where) ? where : undefined;
}

/** The place of the cell whose text the cell with a row and a column has, which is another one where cells are merged down. */
export function textCell(table: TableBlock, row: number, column: number): PressCellIn | undefined {
	const grid = gridOf(table);
	const found = grid[row - 1]?.[column - 1];
	return found && placeOf(cellOver(grid, topRow(grid, row - 1, found.left), found.left));
}

/** What a cell covers of the grid, in all the rows it is merged down through. */
function areaOf(grid: Grid, { row, column }: PressCellIn): GridArea[] {
	const found = grid[row - 1]?.[column - 1];
	if (found === undefined) return [];
	const { left, right } = found;
	return [{ top: row - 1, bottom: bottomRow(grid, row - 1, left), left, right }];
}

/** The area that holds two others. */
function areaAround(one: GridArea, other: GridArea): GridArea {
	return {
		top: Math.min(one.top, other.top),
		bottom: Math.max(one.bottom, other.bottom),
		left: Math.min(one.left, other.left),
		right: Math.max(one.right, other.right),
	};
}

/** An area with the rest of its rows, of its columns, or of both. */
function widened(area: GridArea, unit: CellUnit): GridArea {
	const everyRow = { top: 0, bottom: Number.POSITIVE_INFINITY };
	const everyColumn = { left: 0, right: Number.POSITIVE_INFINITY };
	return {
		...area,
		...(unit === "column" || unit === "table" ? everyRow : {}),
		...(unit === "row" || unit === "table" ? everyColumn : {}),
	};
}

/** The places of the cells that reach into an area, row by row, each once. */
function cellsIn(table: TableBlock, area: GridArea): PressCellIn[] {
	const found = new Set<PressCellIn>();
	for (const [row, cells] of gridOf(table).entries()) {
		if (row < area.top || row > area.bottom) continue;
		for (const [at, { left, right }] of cells.entries()) {
			const isInside = left <= area.right && right >= area.left;
			const place = isInside ? textCell(table, row + 1, at + 1) : undefined;
			if (place !== undefined) found.add(place);
		}
	}
	return [...found].sort((a, b) => a.row - b.row || a.column - b.column);
}

/** The area that some cells of a table cover together, or undefined when it has none of them. */
export function areaOfCells(
	table: TableBlock,
	cells: readonly PressCellIn[],
): GridArea | undefined {
	const grid = gridOf(table);
	const areas = cells.flatMap((place) => areaOf(grid, place));
	const [first] = areas;
	return first && areas.reduce(areaAround, first);
}

/** Selects the cells that reach into an area. Undefined when there are none. */
export function selectedArea(table: TableBlock, area: GridArea): CellSelection | undefined {
	const cells = cellsIn(table, area);
	const [anchor, head] = [cells[0], cells.at(-1)];
	if (anchor === undefined || head === undefined) return undefined;
	return { kind: "cells", cells, anchor, head };
}

/** Selects the cells between those named, the first and the last of which are its corners, or the whole rows or columns they reach. Undefined when there are none. */
export function selectedCells(
	table: TableBlock,
	named: readonly PressCellIn[],
	unit: CellUnit,
): CellSelection | undefined {
	const area = areaOfCells(table, named);
	const selected = area && selectedArea(table, widened(area, unit));
	const [anchor, head] = [named[0], named.at(-1)];
	if (selected === undefined || anchor === undefined || head === undefined) return undefined;
	return unit === "cell" ? { ...selected, anchor, head } : selected;
}

/** The place of the cell a step from another one, past all that it covers, or undefined at the table's edge. */
export function cellBeyond(
	table: TableBlock,
	from: PressCellIn,
	{ rows, columns }: CellStep,
): PressCellIn | undefined {
	const grid = gridOf(table);
	const [area] = areaOf(grid, from);
	if (area === undefined) return undefined;
	const row = rows > 0 ? area.bottom + 1 : area.top + rows;
	const column = columns > 0 ? area.right + 1 : area.left + columns;
	return coveringCell(table, row, column);
}

/** The place of the cell whose text shows in a row and a column of the grid, both from 0. */
function coveringCell(table: TableBlock, row: number, column: number): PressCellIn | undefined {
	const grid = gridOf(table);
	const found = cellOver(grid, row, column);
	return found && textCell(table, row + 1, (grid[row]?.indexOf(found) ?? 0) + 1);
}

/** The largest of the units that some cells of a table are the whole of. */
export function wholeUnit(table: TableBlock, cells: readonly PressCellIn[]): CellUnit {
	const units = ["table", "row", "column"] as const;
	const whole = units.find(
		(unit) => selectedCells(table, cells, unit)?.cells.length === cells.length,
	);
	return whole ?? "cell";
}

/** The place of the cell in a row and a column of the grid, both from 0, or of the last ones of a table or row that ends before them. */
export function nearestPlace(
	table: TableBlock,
	row: number,
	column: number,
): PressCellIn | undefined {
	const at = Math.min(row, table.rows.length - 1);
	const last = table.rows[at]?.cells.length ?? 0;
	return coveringCell(table, at, column) ?? textCell(table, at + 1, last);
}

/** The place of the first or the last cell of a column that a cell is in; a row too short for it gives its last cell. */
export function columnEnd(
	table: TableBlock,
	from: PressCellIn,
	end: "first" | "last",
): PressCellIn | undefined {
	const grid = gridOf(table);
	const [area] = areaOf(grid, from);
	const row = end === "first" ? 0 : grid.length - 1;
	return nearestPlace(table, row, area?.left ?? 0);
}
