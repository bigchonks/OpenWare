import { batch } from "solid-js";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlide,
	currentNumber,
	currentSlide,
	documentPackage,
	objectSelection,
} from "../../model/document.ts";
import {
	cellsIn,
	mergeCells,
	regionAround,
	splitCell,
	wholeRegion,
} from "../../model/grid-cells.ts";
import { insertLines, removeLines } from "../../model/grid-lines.ts";
import {
	editedCell,
	editedTable,
	onlyTable,
	selectedCells,
	selectedTables,
	selectObjects,
} from "../../model/object-selection.ts";
import { readPart, withPart } from "../../model/package.ts";
import type { ObjectSelection } from "../../model/place.ts";
import { removeSelectedObjects } from "../../model/remove-objects.ts";
import type { CellPosition, DrawnCell } from "../../model/table.ts";
import { cellAt } from "../../model/table-cells.ts";
import {
	type GridAxis,
	type GridRegion,
	type LineRange,
	readGrid,
	type TableGrid,
	withGrid,
} from "../../model/table-grid.ts";
import { type TableSize, tableSizeFrom } from "../../model/table-size.ts";
import { replaceElement } from "../../model/xml.ts";

/** What the Split Cells dialog starts with, and a cell is split into unless a command tells another. */
export const USUAL_SPLIT: TableSize = { columns: 2, rows: 1 };

/** The Split Cells dialog, which runs table.split-cells. */
export const splitDialog = commandDialog();

// What the commands act on

/** The selected cells, or else the one that holds the text cursor; none while the table is selected as an object. */
function actedCells(): readonly DrawnCell[] {
	const [selected, cursor] = [selectedCells(), editedCell()];
	if (selected.length > 0) return selected;
	return cursor === undefined ? [] : [cursor];
}

/** The rows and columns of the cells that the commands act on, or undefined when there are none. */
function actedRegion(grid: TableGrid): GridRegion | undefined {
	const sources = new Set(actedCells().map(({ source }) => source));
	return regionAround(grid.cells.filter(({ source }) => sources.has(source)));
}

// What is selected afterwards

/** A place of a grid, whose lines count from 0, as the state counts it. */
function positionAt(row: number, column: number): CellPosition {
	return { row: row + 1, column: column + 1 };
}

/** The text cursor at the start of the cell that covers the first place of a region, or the last one of a grid that ends before it. */
function cursorIn(grid: TableGrid, region: GridRegion): ObjectSelection {
	const rows = { start: Math.min(region.rows.start, grid.rows.length - 1), size: 1 };
	const columns = { start: Math.min(region.columns.start, grid.columns.length - 1), size: 1 };
	const [cell] = cellsIn(grid, { rows, columns });
	const cursor = positionAt(cell?.rows.start ?? 0, cell?.columns.start ?? 0);
	return { ...objectSelection(), text: { start: 0, end: 0 }, cells: { cursor } };
}

/** The same cells and text as are selected now, where a grid has them. */
function movedSelection(grid: TableGrid): ObjectSelection {
	const edited = editedTable();
	if (edited === undefined) return objectSelection();
	const { table, cells } = edited;
	const moved = (place: CellPosition): CellPosition => {
		const before = cellAt(table, place);
		const after = grid.cells.find(({ source }) => source === before?.source);
		if (before === undefined || after === undefined) return place;
		return positionAt(
			after.rows.start + place.row - before.row,
			after.columns.start + place.column - before.column,
		);
	};
	const { cursor, to } = cells;
	return { ...objectSelection(), cells: { cursor: moved(cursor), to: to && moved(to) } };
}

// Commands

/** A table's new grid, and what is selected in it. */
interface ChangedGrid {
	readonly grid: TableGrid;
	readonly selection: ObjectSelection;
}

/** Changes the grid of the table that is edited or selected. */
function changeGrid(change: (grid: TableGrid) => ChangedGrid): void {
	const [pack, slide, table] = [documentPackage(), currentSlide(), onlyTable()];
	if (pack === null || slide === undefined || table === undefined) return;
	const { grid, selection } = change(readGrid(table.source));
	const frame = withGrid(table.source, grid, currentNumber());
	const root = replaceElement(readPart(pack, slide.path), table.source, frame);
	changeSlide(withPart(pack, slide.path, root), selection);
}

/** Adds as many rows or columns as the selected cells span, beside them. While the table is selected as an object, it adds one at its edge. */
function addLines(axis: GridAxis, side: "before" | "after"): void {
	changeGrid((before) => {
		const edge = { start: side === "before" ? 0 : before[axis].length - 1, size: 1 };
		const like = actedRegion(before)?.[axis] ?? edge;
		const at = side === "before" ? like.start : like.start + like.size;
		const grid = insertLines(before, { axis, at, like }, currentNumber());
		return { grid, selection: movedSelection(grid) };
	});
}

/** Deletes the selected tables, whatever else is selected. */
function deleteTables(): void {
	batch(() => {
		selectObjects(selectedTables().map(({ name }) => name));
		removeSelectedObjects();
	});
}

/** Deletes the rows or columns of the selected cells, or the whole table when those are all it has. */
function deleteLines(axis: GridAxis): void {
	const table = onlyTable();
	if (table === undefined) return;
	const before = readGrid(table.source);
	const region = actedRegion(before);
	if (region === undefined) return;
	if (region[axis].size === before[axis].length) {
		deleteTables();
		return;
	}
	const grid = removeLines(before, axis, region[axis]);
	changeGrid(() => ({ grid, selection: cursorIn(grid, region) }));
}

/** Merges the selected cells, and those merged before that reach into their block. */
function mergeSelected(): void {
	changeGrid((before) => {
		const region = actedRegion(before);
		if (region === undefined) return { grid: before, selection: objectSelection() };
		const whole = wholeRegion(before, region);
		const grid = mergeCells(before, whole, currentNumber());
		return { grid, selection: cursorIn(grid, whole) };
	});
}

/** The last line of what the lines of `range` were split into, counting from 1, when `before` lines became `after`. */
function lastLine({ start, size }: LineRange, before: number, after: number): number {
	return after - (before - start - size);
}

/** The block of cells that the selected ones were split into, or the text cursor in the cell where it was. */
function splitSelection(before: TableGrid, grid: TableGrid): ObjectSelection {
	const region = selectedCells().length === 0 ? undefined : actedRegion(before);
	if (region === undefined) return movedSelection(grid);
	const to = {
		row: lastLine(region.rows, before.rows.length, grid.rows.length),
		column: lastLine(region.columns, before.columns.length, grid.columns.length),
	};
	const { cells, ...start } = cursorIn(grid, region);
	return { ...start, cells: cells && { ...cells, to } };
}

function splitSelected(args: Arguments): void {
	const counts = tableSizeFrom(args, USUAL_SPLIT);
	// One column and one row are what each cell is already.
	if (counts.columns === 1 && counts.rows === 1) return;
	changeGrid((before) => {
		const grid = actedCells().reduce(
			(current, { source }) => splitCell(current, source, counts, currentNumber()),
			before,
		);
		return { grid, selection: splitSelection(before, grid) };
	});
}

/** Whether no table that has cells is edited or selected alone. */
function hasNoGrid(): boolean {
	const table = onlyTable()?.table;
	return !table || table.rows.length === 0 || table.columns.length === 0;
}

/** A command that adds rows or columns, also to a table that is selected as an object. */
function adding(axis: GridAxis, side: "before" | "after"): Command {
	return { run: () => addLines(axis, side), disabled: hasNoGrid };
}

/** A command that needs cells to act on, and so is disabled while the table is selected as an object. */
function onCells(run: Command["run"]): Command {
	return { run, disabled: () => editedCell() === undefined };
}

export const commands: Commands = {
	"table.insert-row-above": adding("rows", "before"),
	"table.insert-row-below": adding("rows", "after"),
	"table.insert-column-left": adding("columns", "before"),
	"table.insert-column-right": adding("columns", "after"),
	"table.delete-rows": onCells(() => deleteLines("rows")),
	"table.delete-columns": onCells(() => deleteLines("columns")),
	"table.delete": { run: deleteTables, disabled: () => selectedTables().length === 0 },
	"table.merge-cells": { run: mergeSelected, disabled: () => selectedCells().length < 2 },
	"table.split-cells": {
		...onCells(splitSelected),
		dialog: (typed) => ({ ...tableSizeFrom(typed, USUAL_SPLIT) }),
	},
};
