import { t } from "../text.ts";
import type { Change } from "./edit-text.ts";
import { cellOver, type GridCell, gridOf } from "./grid-cells.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { isCell, storyAt } from "./places.ts";
import type { Selection } from "./selection.ts";
import type { RowsSource } from "./sort-source.ts";
import { replaceBlocks, type TableBlock } from "./stories.ts";
import { type GridArea, selectedArea } from "./table-grid.ts";
import { changeRows, rowWith } from "./table-parts.ts";
import type { XmlElement } from "./xml.ts";

/** Which rows of a table are sorted, from 0, the last one included, and by the numbers they get. */
interface RowOrder {
	readonly top: number;
	readonly order: readonly number[];
}

/** Whether a cell is merged down into or among some rows, or out of them, which would not stay together. */
export function areMerged({ rows }: TableBlock, top: number, bottom: number): boolean {
	const reached = rows.slice(top, bottom + 2);
	return reached.some(({ cells }) => cells.some(({ continues }) => continues));
}

/** Checks that no cell is merged down into or among some rows. */
export function checkUnmerged(table: TableBlock, top: number, bottom: number): void {
	if (areMerged(table, top, bottom)) throw new Error(t("problem.sort-merged"));
}

/** The selected cells of rows, one in each and all in one column. Throws when other cells are selected or none. */
function cellsOfColumn({ table, selected }: RowsSource, top: number, count: number): GridCell[] {
	const grid = gridOf(table);
	const isAlone = (cell: GridCell | undefined): cell is GridCell =>
		cell !== undefined && cell.left === selected?.left && cell.right === selected.right;
	const cells = Array.from({ length: count }, (_, index) =>
		cellOver(grid, top + index, selected?.left ?? 0),
	);
	if (!cells.every(isAlone)) throw new Error(t("problem.sort-column"));
	return cells;
}

/** The table with its rows in another order. */
function withRowsMoved(table: TableBlock, { top, order }: RowOrder): XmlElement {
	return changeRows(table, (row, index) => {
		const from = order[index - top];
		const moved = from === undefined ? row : (table.rows[top + from] ?? row);
		return [moved.element];
	});
}

/** The table with the selected cells of one column in another order, and all others where they are. */
function withCellsMoved(source: RowsSource, { top, order }: RowOrder): XmlElement {
	const cells = cellsOfColumn(source, top, order.length);
	return changeRows(source.table, (row, index) => {
		const stood = cells[index - top];
		const moved = cells[order[index - top] ?? -1];
		if (stood === undefined || moved === undefined) return [row.element];
		return rowWith(row, new Map([[stood.cell.element, [moved.cell.element]]]));
	});
}

/** What is selected once rows are sorted: the same part of the table, or what is selected in a cell that has moved. */
function selectionAfter(
	table: TableBlock | undefined,
	{ selected, area }: { selected: Selection; area: GridArea | undefined },
	{ top, order }: RowOrder,
): Selection {
	if (area !== undefined) return (table && selectedArea(table, area)) ?? selected;
	if (selected.kind !== "text" || !isCell(selected.in)) return selected;
	const at = order.indexOf(selected.in.row - 1 - top);
	return at < 0 ? selected : { ...selected, in: { ...selected.in, row: top + at + 1 } };
}

/** Puts rows of a table in another order, or only the selected cells of one column. */
export function rowsSorted(
	document: OpenDocument,
	source: RowsSource,
	{ isColumnOnly, selected, ...rows }: RowOrder & { isColumnOnly: boolean; selected: Selection },
): Change {
	const { story, element, number } = source.table;
	const changed = isColumnOnly ? withCellsMoved(source, rows) : withRowsMoved(source.table, rows);
	const root = replaceBlocks(story, new Map([[element, [changed]]]));
	const pack = withPart(document.pack, story.part, root);
	const table = storyAt(openDocument(pack), story.where).tables[number - 1];
	return { pack, selection: selectionAfter(table, { selected, area: source.selected }, rows) };
}
