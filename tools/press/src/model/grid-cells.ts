import type { TableBlock, TableCell } from "./stories.ts";
import { findChild, numberAttribute } from "./xml.ts";

/** A cell with the columns of the grid that it covers in its row. */
export interface GridCell {
	readonly cell: TableCell;
	readonly left: number;
	readonly right: number;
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

/** The last row, from 0, that a cell merged down goes on in. */
export function bottomRow(grid: Grid, row: number, column: number): number {
	let bottom = row;
	while (cellOver(grid, bottom + 1, column)?.cell.continues) bottom += 1;
	return bottom;
}

/** The row, from 0, of the cell that holds the text of one merged down. */
function topRow(grid: Grid, row: number, column: number): number {
	let top = row;
	while (cellOver(grid, top, column)?.cell.continues) top -= 1;
	return top;
}

/** The cell whose text the cell with a row and a column has, which is another one where cells are merged down. */
export function cellWithText(table: TableBlock, row: number, column: number): GridCell | undefined {
	const grid = gridOf(table);
	const found = grid[row - 1]?.[column - 1];
	return found && cellOver(grid, topRow(grid, row - 1, found.left), found.left);
}
