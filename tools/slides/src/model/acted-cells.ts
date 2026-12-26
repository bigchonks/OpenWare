import { regionAround } from "./grid-cells.ts";
import { editedCell, onlyTable, selectedCells } from "./object-selection.ts";
import type { DrawnCell } from "./table.ts";
import type { GridRegion, TableGrid } from "./table-grid.ts";

/** The cells that commands act on: the selected ones, or else the one that holds the text cursor. There are none while the table is selected as an object. */
export function actedCells(): readonly DrawnCell[] {
	const [selected, cursor] = [selectedCells(), editedCell()];
	if (selected.length > 0) return selected;
	return cursor === undefined ? [] : [cursor];
}

/** The rows and columns of the cells that commands act on, in the grid of their table, or undefined when there are none. */
export function actedRegion(grid: TableGrid): GridRegion | undefined {
	const sources = new Set(actedCells().map(({ source }) => source));
	return regionAround(grid.cells.filter(({ source }) => sources.has(source)));
}

/** Whether no table that has cells is edited or selected alone. */
export function hasNoGrid(): boolean {
	const table = onlyTable()?.table;
	return !table || table.rows.length === 0 || table.columns.length === 0;
}
