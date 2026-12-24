import type { DrawnObject } from "./objects.ts";
import type { CellPosition, CellSelection, DrawnCell, DrawnTable } from "./table.ts";

/** The objects that stand for cells, each made once, as the same cell is the same object then. */
const objects = new WeakMap<DrawnCell, DrawnObject>();

/** A cell of a table as an object of its own that holds text, named after the table, for the commands on text to act on. */
export function cellObject(table: DrawnObject, cell: DrawnCell): DrawnObject {
	const known = objects.get(cell);
	if (known !== undefined) return known;
	const { source, text, width, height, fill } = cell;
	const made: DrawnObject = { ...table, source, text, width, height, fill, table: null };
	objects.set(cell, made);
	return made;
}

/** The cells that a table shows, row by row: all but those that merged cells cover. */
export function shownCells({ cells }: DrawnTable): DrawnCell[] {
	return cells.flat().filter((cell) => !cell.isCovered);
}

/** Whether a cell reaches over a place of its table. */
function covers(
	{ row, column, rowSpan, columnSpan }: DrawnCell,
	{ row: atRow, column: atColumn }: CellPosition,
): boolean {
	const isInRows = row <= atRow && atRow < row + rowSpan;
	return isInRows && column <= atColumn && atColumn < column + columnSpan;
}

/** The cell that a table shows at a place, a merged one where it covers the place, or undefined outside of the table. */
export function cellAt(table: DrawnTable, place: CellPosition): DrawnCell | undefined {
	const cell = table.cells[place.row - 1]?.[place.column - 1];
	return cell?.isCovered ? shownCells(table).find((each) => covers(each, place)) : cell;
}

/** The cells shown in the selected block, row by row; none while only the cursor is in a cell. */
export function cellsInBlock(
	table: DrawnTable,
	{ cursor, to }: CellSelection,
): readonly DrawnCell[] {
	if (to === undefined) return [];
	const isBetween = (at: number, one: number, other: number) =>
		at >= Math.min(one, other) && at <= Math.max(one, other);
	return shownCells(table).filter(
		({ row, column }) =>
			isBetween(row, cursor.row, to.row) && isBetween(column, cursor.column, to.column),
	);
}
