import { addObject } from "../../model/add-object.ts";
import { numberFrom, optionalText } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { commandDialog } from "../../model/command-dialog.ts";
import {
	changeSlide,
	currentNumber,
	currentSlide,
	documentPackage,
	presentation,
} from "../../model/document.ts";
import { insertLines } from "../../model/grid-lines.ts";
import {
	editedCell,
	editedTable,
	onlyTable,
	selectText,
	tableNamed,
} from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { readPart, withPart } from "../../model/package.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { CellPosition, DrawnCell, DrawnTable } from "../../model/table.ts";
import { cellAt, shownCells } from "../../model/table-cells.ts";
import { tableFrame } from "../../model/table-element.ts";
import { readGrid, withGrid } from "../../model/table-grid.ts";
import { type TableSize, tableSizeFrom } from "../../model/table-size.ts";
import { plainText } from "../../model/text.ts";
import { replaceElement } from "../../model/xml.ts";
import { t } from "../../text.ts";

/** What new tables are named before their number, as files name them in every language. */
const NAME = "Table";

/** A new table's size and place in points: its share of the slide's width, its top, and the height of a row for text of 18 pt. */
const WIDTH_SHARE = 0.67;
const TOP = 56.88;
const ROW_HEIGHT = 29.2;

/** The size that the dialog starts with, which a table has unless a command tells another. */
export const NEW_TABLE: TableSize = { columns: 5, rows: 2 };

/** The Insert Table dialog, which runs table.insert. */
export const tableDialog = commandDialog();

function insertTable(args: Arguments): void {
	const size = tableSizeFrom(args, NEW_TABLE);
	const slideWidth = presentation()?.size.width ?? 0;
	const width = slideWidth * WIDTH_SHARE;
	const place = { left: (slideWidth - width) / 2, top: TOP, width, rowHeight: ROW_HEIGHT };
	addObject(NAME, (identity) => tableFrame({ identity, ...place, ...size }), true);
}

/** Selects the text of a cell, with the cursor in it. */
function selectCell({ name }: DrawnObject, { row, column, text }: DrawnCell): void {
	const all = { start: 0, end: plainText(text).length };
	selectText(name, all, { cursor: { row, column } });
}

/** Adds a row at the bottom of a table, with the cursor in its first cell. */
function addRow({ name, source }: DrawnObject, { rows }: DrawnTable): void {
	const [pack, slide] = [documentPackage(), currentSlide()];
	if (pack === null || slide === undefined) return;
	const last = { start: rows.length - 1, size: 1 };
	const added = { axis: "rows", at: rows.length, like: last } as const;
	const grid = insertLines(readGrid(source), added, currentNumber());
	const longer = withGrid(source, grid, currentNumber());
	const root = replaceElement(readPart(pack, slide.path), source, longer);
	changeSlide(withPart(pack, slide.path, root), {
		names: new Set([name]),
		text: { start: 0, end: 0 },
		cells: { cursor: { row: rows.length + 1, column: 1 } },
	});
}

/** Moves the cursor to the next cell, or to the previous one. After the last cell it goes on in a new row, and before the first it stays. */
function moveToCell(step: 1 | -1): void {
	const [edited, cell] = [editedTable(), editedCell()];
	if (edited === undefined || cell === undefined) return;
	const { object, table } = edited;
	const cells = shownCells(table);
	const next = cells[cells.indexOf(cell) + step];
	if (next !== undefined) selectCell(object, next);
	else if (step === 1) addRow(object, table);
}

/** The place [row, column] of the cell above or below the one with the cursor, or undefined where the table ends. */
export function cellInRow(side: "above" | "below"): readonly [number, number] | undefined {
	const [edited, cell] = [editedTable(), editedCell()];
	if (edited === undefined || cell === undefined) return undefined;
	const row = side === "above" ? cell.row - 1 : cell.row + cell.rowSpan;
	const next = cellAt(edited.table, { row, column: cell.column });
	return next && [next.row, next.column];
}

/** Selects the block of cells between two corners. The cursor is in the first of them. */
function selectBlock(
	{ name }: DrawnObject,
	table: DrawnTable,
	cursor: CellPosition,
	to: CellPosition,
): void {
	const cell = cellAt(table, cursor);
	const all = { start: 0, end: plainText(cell?.text ?? null).length };
	selectText(name, all, { cursor, to });
}

function selectCells(args: Arguments): void {
	const name = optionalText(args, "table");
	const object = name === undefined ? onlyTable() : tableNamed(name);
	if (!object?.table) throw new Error(t("problem.select-table"));
	const { rows, columns } = object.table;
	const [inRows, inColumns] = [
		{ least: 1, most: rows.length },
		{ least: 1, most: columns.length },
	];
	const row = numberFrom(args, "row", inRows);
	const column = numberFrom(args, "column", inColumns);
	const toRow = args.toRow === undefined ? row : numberFrom(args, "toRow", inRows);
	const toColumn = args.toColumn === undefined ? column : numberFrom(args, "toColumn", inColumns);
	selectBlock(object, object.table, { row, column }, { row: toRow, column: toColumn });
}

function selectTable(): void {
	const object = onlyTable();
	if (!object?.table) return;
	const { rows, columns } = object.table;
	const last = { row: rows.length, column: columns.length };
	selectBlock(object, object.table, { row: 1, column: 1 }, last);
}

/** Selects the whole rows, or the whole columns, of the selected cells or of the cursor's cell. */
function selectWhole(line: "row" | "column"): void {
	const edited = editedTable();
	if (edited === undefined) return;
	const { object, table, cells } = edited;
	const { cursor, to = cursor } = cells;
	const [first, last] = [Math.min(cursor[line], to[line]), Math.max(cursor[line], to[line])];
	if (line === "row") {
		const end = { row: last, column: table.columns.length };
		selectBlock(object, table, { row: first, column: 1 }, end);
	} else {
		selectBlock(object, table, { row: 1, column: first }, { row: table.rows.length, column: last });
	}
}

/** A command that needs the text cursor in a table, and so is disabled while the table is selected as an object. */
function inTable(run: Command["run"]): Command {
	return { run, disabled: () => editedCell() === undefined };
}

export const commands: Commands = {
	"table.insert": {
		...onSlide(insertTable),
		dialog: (typed) => ({ ...tableSizeFrom(typed, NEW_TABLE) }),
	},
	// Moving on repeats nothing: the row it may add belongs to the end of that table.
	"table.next-cell": { ...inTable(() => moveToCell(1)), repeats: () => null },
	"table.previous-cell": inTable(() => moveToCell(-1)),
	"table.select-cells": onSlide(selectCells),
	"table.select-table": { run: selectTable, disabled: () => onlyTable() === undefined },
	"table.select-row": inTable(() => selectWhole("row")),
	"table.select-column": inTable(() => selectWhole("column")),
};
