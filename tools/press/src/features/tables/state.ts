import type { HeadlessSession } from "@openware/tool-sdk/headless";
import { createSignal } from "solid-js";
import { choice, flag } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type CommandState, commandActions, runCommand } from "../../model/command-actions.ts";
import { applyEdit, currentDocument, mode, selection, typingFormat } from "../../model/document.ts";
import { replaceRange } from "../../model/edit-text.ts";
import { type AutoFit, insertTable } from "../../model/insert-table.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { isCell, type Where } from "../../model/places.ts";
import { isEmpty, rangeOf } from "../../model/selection.ts";
import { cursorCell, goToNextCell, goToPreviousCell } from "../../model/table-cells.ts";
import { currentColumn } from "../../model/text-column.ts";
import { applyTyping } from "../../model/typing.ts";
import { t } from "../../text.ts";

const INSERT = "table.insert";
const NEXT = "table.next-cell";
const PREVIOUS = "table.previous-cell";
const TAB = "table.type-tab";

export const AUTOFITS: readonly AutoFit[] = ["fixed", "contents", "window"];

export const MOST_COLUMNS = 63;
export const MOST_ROWS = 32_767;

/** The most cells a new table has, so that the largest numbers of columns and rows together cannot fill the memory. */
const MOST_CELLS = 200_000;

/** The least and the most points that a column is wide, and those lengths in centimetres as Press gives them. */
export const LEAST_WIDTH = 0.7;
export const MOST_WIDTH = 1584;
export const SHOWN_WIDTHS = { least: 0.02, most: 55.87 };

/** The sizes in the grid of the Table menu. */
const GRID_COLUMNS = 10;
const GRID_ROWS = 8;

/** What the Insert Table dialog sets. */
export interface TableSettings {
	readonly columns: number;
	readonly rows: number;
	readonly autofit: AutoFit;
	/** The width of each column in points, or auto to share out the room there is. */
	readonly columnWidth: number | "auto";
	readonly remember: boolean;
}

const USUAL: TableSettings = {
	columns: 5,
	rows: 2,
	autofit: "fixed",
	columnWidth: "auto",
	remember: false,
};

/** What the Insert Table dialog opens with. */
const [opening, setOpening] = createSignal(USUAL);
/** Whether the Insert Table dialog is open. */
const [insertingTable, setInsertingTable] = createSignal(false);

export { insertingTable, opening };

/** Forgets the numbers that an earlier session had remembered. */
export function startTableChoices(): void {
	setOpening(USUAL);
}

/** The whole number from 1 to `most` that an argument holds, or `usual` when it is left out. */
function countArgument(value: unknown, usual: number, most: number): number {
	if (value === undefined) return usual;
	const isCount = typeof value === "number" && Number.isInteger(value);
	if (isCount && value >= 1 && value <= most) return value;
	throw new Error(t("problem.number-between", { least: 1, most }));
}

function widthArgument(value: unknown, usual: TableSettings["columnWidth"]) {
	if (value === undefined) return usual;
	if (value === "auto") return value;
	if (typeof value === "number" && value >= LEAST_WIDTH && value <= MOST_WIDTH) return value;
	throw new Error(t("problem.measurement-between", SHOWN_WIDTHS));
}

/** The settings that arguments give, those left out as the dialog opens with them. */
function tableSettings(args: Arguments): TableSettings {
	const usual = opening();
	const columns = countArgument(args.columns, usual.columns, MOST_COLUMNS);
	const rows = countArgument(args.rows, usual.rows, MOST_ROWS);
	return {
		columns,
		rows,
		autofit: choice(args, "autofit", { choices: AUTOFITS, usual: usual.autofit }),
		columnWidth: widthArgument(args.columnWidth, usual.columnWidth),
		remember: flag(args, "remember"),
	};
}

/** Whether a text is an object's, or a cell of a table in one. */
function isInObject(where: Where): boolean {
	if (where === null) return false;
	return isCell(where) ? isInObject(where.in ?? null) : "object" in where;
}

/** Whether no table can go where the selection is: while Viewing, with something selected, and in objects. */
function hasNoPlace(): boolean {
	const selected = selection();
	if (mode() === "Viewing" || selected.kind !== "text") return true;
	return !isEmpty(selected) || isInObject(selected.in);
}

function insertAtCursor(settings: TableSettings): void {
	if (settings.columns * settings.rows > MOST_CELLS) {
		throw new Error(t("problem.most-cells", { most: MOST_CELLS }));
	}
	const selected = selection();
	if (hasNoPlace() || selected.kind !== "text") return;
	const place = { in: selected.in, ...selected.head };
	const table = { ...settings, room: currentColumn().width };
	applyEdit({
		...insertTable(currentDocument(), place, table, typingFormat()),
		name: t("tables.insert"),
		repeat: () => insertAtCursor(settings),
	});
}

const insert: Command = {
	run(args) {
		const settings = tableSettings(args);
		insertAtCursor(settings);
		if (settings.remember) setOpening({ ...settings, remember: false });
	},
	disabled: hasNoPlace,
	dialog: (typed) => ({ ...tableSettings(typed) }),
};

/** Whether the cursor is in a table or cells are selected, which the Table menu shows for. */
export function isInTable(): boolean {
	return cursorCell() !== undefined;
}

/** Types text in a cell, where a tab goes to the next one otherwise. */
function typeInCell(text: string): void {
	const selected = selection();
	if (!isInTable() || selected.kind !== "text") return;
	const change = replaceRange(currentDocument(), rangeOf(selected), text, typingFormat());
	applyTyping(change, text, typeInCell);
}

export const commands: Commands = {
	[INSERT]: insert,
	[NEXT]: { run: goToNextCell, disabled: () => !isInTable() },
	[PREVIOUS]: { run: goToPreviousCell, disabled: () => !isInTable() },
	[TAB]: {
		run: () => typeInCell("\t"),
		disabled: () => mode() === "Viewing" || !isInTable() || selection().kind === "cells",
	},
};

/** Closes the Insert Table dialog. */
export function closeInsertTable(): void {
	setInsertingTable(false);
}

/** Inserts the table that the dialog asks for, which stays open on a problem. */
export async function acceptTable(session: HeadlessSession, settings: Arguments): Promise<void> {
	try {
		await session.run(INSERT, settings);
		closeInsertTable();
	} catch {
		// The dialog shows the problem that the session's state now holds.
	}
}

/** The grid's items, each inserting a table of its size. */
function gridSizes(session: HeadlessSession, disabled: boolean): MenuAction[] {
	return Array.from({ length: GRID_COLUMNS * GRID_ROWS }, (_, at) => {
		const columns = (at % GRID_COLUMNS) + 1;
		const rows = Math.floor(at / GRID_COLUMNS) + 1;
		const size = { columns, rows, autofit: "fixed", columnWidth: "auto" };
		return {
			label: t("tables.size", { columns, rows }),
			disabled,
			run: () => void runCommand(session, INSERT, size),
		};
	});
}

/** The Table submenu of the Insert menu, and the items of the Table menu that shows while the cursor is in a table. */
export function tableActions(session: HeadlessSession, state: CommandState) {
	const { plain } = commandActions(session, state);
	const disabled = state.disabled.includes(INSERT);
	const insertMenu: MenuAction = {
		label: t("tables.menu"),
		submenu: [
			{ label: t("tables.sizes"), sizes: gridSizes(session, disabled) },
			{ label: t("tables.insert"), disabled, run: () => setInsertingTable(true) },
		],
	};
	const menu = [
		plain(NEXT, t("tables.next-cell"), "Tab"),
		plain(PREVIOUS, t("tables.previous-cell"), "Shift+Tab"),
		plain(TAB, t("tables.type-tab"), "Ctrl+Tab"),
	];
	return { insert: insertMenu, menu };
}
