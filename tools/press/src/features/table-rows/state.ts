import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, wholeNumber } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, mode, selection } from "../../model/document.ts";
import {
	cellsDeleted,
	cellsInserted,
	columnsDeleted,
	columnsInserted,
	deleteTable,
	rowsDeleted,
	rowsInserted,
	selectedUnit,
	type TableTarget,
	tableTarget,
} from "../../model/edit-table.ts";
import type { Change } from "../../model/edit-text.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pointSize } from "../../model/page-scale.ts";
import { isInBody, sameWhere } from "../../model/places.ts";
import { currentLayout } from "../../model/state.ts";
import type { TableBlock } from "../../model/stories.ts";
import { type TableBox, tablesOnPage } from "../../model/table-boxes.ts";
import { cursorCell } from "../../model/table-cells.ts";
import { t } from "../../text.ts";
import { edgeNear } from "./logic/edge-near.ts";

const ROW_ABOVE = "table.insert-row-above";
const ROW_BELOW = "table.insert-row-below";
const COLUMN_LEFT = "table.insert-column-left";
const COLUMN_RIGHT = "table.insert-column-right";
const INSERT_CELLS = "table.insert-cells";
const DELETE_ROWS = "table.delete-rows";
const DELETE_COLUMNS = "table.delete-columns";
const DELETE_CELLS = "table.delete-cells";
const DELETE_TABLE = "table.delete";

const INSERT_SHIFTS = ["right", "down", "row", "column"] as const;
const DELETE_SHIFTS = ["left", "up", "row", "column"] as const;

/** What a dialog about cells does with them. */
type CellsAction = "insert" | "delete";

/** Which of the dialogs Insert Cells and Delete Cells is open. */
const [changingCells, setChangingCells] = createSignal<CellsAction | null>(null);

export { changingCells };

/** What the dialogs open with and offer, and the command that each runs. */
export const CELL_DIALOGS = {
	insert: { command: INSERT_CELLS, usual: "down", shifts: INSERT_SHIFTS },
	delete: { command: DELETE_CELLS, usual: "left", shifts: DELETE_SHIFTS },
} as const;

function isDisabled(): boolean {
	return mode() === "Viewing" || cursorCell() === undefined;
}

/** Changes the table with the cursor as one step, which the Undo list calls `name`. */
function changeTable(name: () => string, change: (target: TableTarget) => Change): void {
	const target = isDisabled() ? undefined : tableTarget();
	if (target === undefined) return;
	applyEdit({ ...change(target), name: name(), repeat: () => changeTable(name, change) });
}

/** A command that takes no arguments. */
function plainCommand(name: () => string, change: (target: TableTarget) => Change): Command {
	return { run: () => changeTable(name, change), disabled: isDisabled };
}

/** The first and the last of the rows or columns that something goes beside, from 0. */
interface Span {
	readonly first: number;
	readonly last: number;
}

/** Inserts as many rows or columns as a span has, before it or after it. */
function besideSpan({ first, last }: Span, side: "before" | "after") {
	const count = last - first + 1;
	return side === "before"
		? { at: first, count, like: first }
		: { at: last + 1, count, like: last };
}

/** The row or column that an argument names, or `selected` when it is left out. Throws `missing` when the table has fewer. */
function spanArgument(
	value: { readonly args: Arguments; readonly name: "row" | "column" },
	selected: Span,
	{ count, missing }: { count: number; missing: (number: number) => string },
): Span {
	const { args, name } = value;
	if (args[name] === undefined) return selected;
	const number = wholeNumber(args, name);
	if (number < 1 || number > count) throw new Error(missing(number));
	return { first: number - 1, last: number - 1 };
}

/** The row that an argument names, or those of the selected cells. */
function rowSpan({ table, area }: TableTarget, args: Arguments): Span {
	const { number, rows } = table;
	const missing = (row: number) => t("problem.no-row", { number, row });
	const selected = { first: area.top, last: area.bottom };
	return spanArgument({ args, name: "row" }, selected, { count: rows.length, missing });
}

/** The column that an argument names, or those of the selected cells. */
function columnSpan({ table, area, widths }: TableTarget, args: Arguments): Span {
	const missing = (column: number) =>
		t("problem.no-table-column", { number: table.number, column });
	const selected = { first: area.left, last: area.right };
	return spanArgument({ args, name: "column" }, selected, { count: widths.length, missing });
}

function insertRowsCommand(name: () => string, side: "before" | "after"): Command {
	return {
		run: (args) =>
			changeTable(name, (target) => rowsInserted(target, besideSpan(rowSpan(target, args), side))),
		disabled: isDisabled,
	};
}

function insertColumnsCommand(name: () => string, side: "before" | "after"): Command {
	return {
		run: (args) =>
			changeTable(name, (target) =>
				columnsInserted(target, besideSpan(columnSpan(target, args), side)),
			),
		disabled: isDisabled,
	};
}

function insertShift(args: Arguments) {
	const { shifts: choices, usual } = CELL_DIALOGS.insert;
	return choice(args, "shift", { choices, usual });
}

function deleteShift(args: Arguments) {
	const { shifts: choices, usual } = CELL_DIALOGS.delete;
	return choice(args, "shift", { choices, usual });
}

const insertCells: Command = {
	run(args) {
		const shift = insertShift(args);
		changeTable(
			() => t("table-rows.insert-cells"),
			(target) => {
				if (shift === "row") return rowsInserted(target, besideSpan(rowSpan(target, {}), "before"));
				if (shift === "column") {
					return columnsInserted(target, besideSpan(columnSpan(target, {}), "before"));
				}
				return cellsInserted(target, shift);
			},
		);
	},
	disabled: isDisabled,
	dialog: (typed) => ({ shift: insertShift(typed) }),
};

const deleteCells: Command = {
	run(args) {
		const shift = deleteShift(args);
		changeTable(
			() => t("table-rows.delete-cells"),
			(target) => {
				if (shift === "row") return rowsDeleted(target);
				return shift === "column" ? columnsDeleted(target) : cellsDeleted(target, shift);
			},
		);
	},
	disabled: isDisabled,
	dialog: (typed) => ({ shift: deleteShift(typed) }),
};

export const commands: Commands = {
	[ROW_ABOVE]: insertRowsCommand(() => t("table-rows.row-above"), "before"),
	[ROW_BELOW]: insertRowsCommand(() => t("table-rows.row-below"), "after"),
	[COLUMN_LEFT]: insertColumnsCommand(() => t("table-rows.column-left"), "before"),
	[COLUMN_RIGHT]: insertColumnsCommand(() => t("table-rows.column-right"), "after"),
	[INSERT_CELLS]: insertCells,
	[DELETE_ROWS]: plainCommand(() => t("table-rows.delete-rows"), rowsDeleted),
	[DELETE_COLUMNS]: plainCommand(() => t("table-rows.delete-columns"), columnsDeleted),
	[DELETE_CELLS]: deleteCells,
	[DELETE_TABLE]: plainCommand(() => t("table-rows.delete-table"), deleteTable),
};

/** Opens the Delete Cells dialog, as Backspace does with some cells of a table selected. */
export function askWhatToDelete(): void {
	setChangingCells("delete");
}

/** Closes the dialog about cells. */
export function closeCellsDialog(): void {
	setChangingCells(null);
}

/** Does what the open dialog asks for, which stays open on a problem. */
export async function acceptCells(
	session: HeadlessSession,
	action: CellsAction,
	shift: string,
): Promise<void> {
	try {
		await session.run(CELL_DIALOGS[action].command, { shift });
		closeCellsDialog();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** Whether a whole table is selected. */
function isTableSelected(): boolean {
	const selected = selection();
	return selected.kind === "cells" && selectedUnit(selected) === "table";
}

/** The Insert and Delete submenus of the Table menu, and the items that the menu of a cell holds after Paste. */
export function tableRowActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(INSERT_CELLS);
	const openInsert: MenuAction = {
		label: t("table-rows.insert-cells"),
		disabled,
		run: () => setChangingCells("insert"),
	};
	const openDelete: MenuAction = {
		label: t("table-rows.delete-cells"),
		disabled,
		run: askWhatToDelete,
	};
	const deleteWhole = plain(DELETE_TABLE, t("table-rows.delete-table"));
	const menu: MenuAction[] = [
		{
			label: t("table-rows.insert"),
			submenu: [
				plain(ROW_ABOVE, t("table-rows.row-above")),
				plain(ROW_BELOW, t("table-rows.row-below")),
				plain(COLUMN_LEFT, t("table-rows.column-left")),
				plain(COLUMN_RIGHT, t("table-rows.column-right")),
				openInsert,
			],
		},
		{
			label: t("table-rows.delete"),
			submenu: [
				openDelete,
				plain(DELETE_COLUMNS, t("table-rows.delete-columns")),
				plain(DELETE_ROWS, t("table-rows.delete-rows")),
				deleteWhole,
			],
		},
	];
	const context = (): MenuAction[] => [
		{
			label: t("table-rows.insert"),
			submenu: [
				plain(COLUMN_LEFT, t("table-rows.columns-left")),
				plain(COLUMN_RIGHT, t("table-rows.columns-right")),
				plain(ROW_ABOVE, t("table-rows.rows-above")),
				plain(ROW_BELOW, t("table-rows.rows-below")),
				openInsert,
			],
		},
		isTableSelected() ? deleteWhole : openDelete,
	];
	return { menu, context };
}

/** Where the button at a table's edge inserts a row or a column. Lengths are points from the page's corner. */
export interface InsertPlace {
	readonly table: TableBlock;
	readonly unit: "row" | "column";
	/** How many rows or columns are before it. */
	readonly before: number;
	readonly left: number;
	readonly top: number;
}

/** How far outside the table's edge the pointer shows the button, which stands there, and how far beside the line between two rows or columns, in CSS pixels. */
const BUTTON_ROOM = 28;
const LINE_REACH = 8;

/** The top of each row of a table that a page shows, and how many rows are before the first of those. */
function rowEdges(page: number, table: TableBlock) {
	const cells = currentLayout().pages[page]?.cells.filter((cell) => cell.table === table) ?? [];
	const tops = new Map(cells.map(({ row, top }) => [row, top]));
	return { edges: [...tops.values()], first: Math.min(...tops.keys()) - 1 };
}

/** The left edge of each column of a table. */
function columnEdges({ table, left }: TableBox): number[] {
	const columns = currentLayout().tables.get(table)?.frame.columns ?? [];
	return columns.map((_, at) => columns.slice(0, at).reduce((edge, width) => edge + width, left));
}

/** A point of a page, or a distance on it, in points. */
interface PagePoint {
	readonly x: number;
	readonly y: number;
}

function rowPlace(page: number, box: TableBox, { x, y }: PagePoint): InsertPlace | undefined {
	const { table, left } = box;
	if (x > left || x < left - BUTTON_ROOM / pointSize()) return undefined;
	const { edges, first } = rowEdges(page, table);
	const at = edgeNear(edges, y, LINE_REACH / pointSize());
	const top = edges[at ?? -1];
	return at === undefined || top === undefined
		? undefined
		: { table, unit: "row", before: first + at, left, top };
}

function columnPlace(box: TableBox, { x, y }: PagePoint): InsertPlace | undefined {
	const { table, top, isStart } = box;
	if (!isStart || y > top || y < top - BUTTON_ROOM / pointSize()) return undefined;
	const edges = columnEdges(box);
	const at = edgeNear(edges, x, LINE_REACH / pointSize());
	const left = edges[at ?? -1];
	return at === undefined || left === undefined
		? undefined
		: { table, unit: "column", before: at, left, top };
}

/** Where a row or a column goes that is inserted with the pointer at a place of a page, in CSS pixels from its corner: beside the line it points at, outside a table's left or top edge. */
export function insertPlaceNear(page: number, pointer: PagePoint): InsertPlace | undefined {
	if (mode() === "Viewing") return undefined;
	const point = { x: pointer.x / pointSize(), y: pointer.y / pointSize() };
	const places = tablesOnPage(page)
		.filter(({ table }) => isInBody(table.story.where))
		.map((box) => rowPlace(page, box, point) ?? columnPlace(box, point));
	return places.findLast((place) => place !== undefined);
}

/** Whether a page still shows the table that a place is at, which an edit makes another one. */
export function isStillThere(page: number, { table }: InsertPlace): boolean {
	return tablesOnPage(page).some((box) => box.table === table);
}

/** Puts the cursor in a table's first cell, unless it is in the table already. */
async function enterTable(session: HeadlessSession, { number, story }: TableBlock): Promise<void> {
	const cursor = cursorCell();
	const isInside = cursor?.table === number && sameWhere(cursor.in ?? null, story.where);
	if (isInside) return;
	const cell = { table: number, row: 1, column: 1 };
	await runCommand(session, "text.place", {
		in: story.where === null ? cell : { ...cell, in: story.where },
	});
}

/** Inserts one row or column at a place. */
export async function insertAt(session: HeadlessSession, place: InsertPlace): Promise<void> {
	const { table, unit, before } = place;
	await enterTable(session, table);
	const isFirst = before === 0;
	if (unit === "row") {
		await runCommand(session, isFirst ? ROW_ABOVE : ROW_BELOW, { row: Math.max(1, before) });
	} else {
		await runCommand(session, isFirst ? COLUMN_LEFT : COLUMN_RIGHT, {
			column: Math.max(1, before),
		});
	}
}
