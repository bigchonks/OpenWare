import type { TableTarget } from "./edit-table.ts";
import { type GridCell, gridOf } from "./grid-cells.ts";

/** What a table is gone through by. */
export type Line = "row" | "column";

/** Where a cell is in its table: its row and its place in that, both from 1. */
interface CellPlace {
	readonly row: number;
	readonly column: number;
}

/** A cell of the first row that has one in the next column, or undefined past the last. */
function cellOfColumn(target: TableTarget, isNext: (cell: GridCell) => boolean) {
	for (const [row, cells] of gridOf(target.table).entries()) {
		const found = cells.findIndex(isNext);
		if (found >= 0) return { row: row + 1, column: found + 1 };
	}
	return undefined;
}

/** A cell of the row or the column before what is selected, or after it, or undefined where there is none. */
export function nextCell(target: TableTarget, line: Line, step: 1 | -1): CellPlace | undefined {
	const { area, table } = target;
	if (line === "row") {
		const row = step < 0 ? area.top - 1 : area.bottom + 1;
		return table.rows[row] === undefined ? undefined : { row: row + 1, column: 1 };
	}
	if (step < 0) return cellOfColumn(target, ({ right }) => right === area.left - 1);
	return cellOfColumn(target, ({ left }) => left === area.right + 1);
}
