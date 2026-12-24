import type { HeadlessSession, PressCellIn } from "@openware/tool-sdk/headless";
import { choice, flag, requiredChoice, wholeNumber } from "../../model/arguments.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { runCommand } from "../../model/command-actions.ts";
import { currentDocument, select, selection } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pointSize } from "../../model/page-scale.ts";
import { sameWhere, storyArgument, tableAround } from "../../model/places.ts";
import { cursorAt } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import type { TableBlock } from "../../model/stories.ts";
import { cursorCell } from "../../model/table-cells.ts";
import {
	CELL_UNITS,
	type CellUnit,
	columnEnd,
	selectedCells,
	textCell,
} from "../../model/table-grid.ts";
import { t } from "../../text.ts";

const SELECT = "table.select";
const MOVE = "table.move-cursor";

const ENDS = ["row-start", "row-end", "column-start", "column-end"] as const;

type End = (typeof ENDS)[number];

/** A cell by its row and its place in that, both from 1. */
type Corner = Pick<PressCellIn, "row" | "column">;

const FIRST: Corner = { row: 1, column: 1 };

/** The names of the arguments that give a corner. */
interface CornerNames {
	readonly row: string;
	readonly column: string;
}

const FROM: CornerNames = { row: "row", column: "column" };
const TO: CornerNames = { row: "toRow", column: "toColumn" };

/** The table that arguments name, or the one the cursor is in. */
function tableArgument(args: Arguments): TableBlock {
	const document = currentDocument();
	const cursor = cursorCell();
	if (cursor !== undefined && args.table === undefined && args.in === undefined) {
		return tableAround(document, cursor);
	}
	const story = storyArgument(document, args.in);
	const number = wholeNumber(args, "table");
	const table = story.tables[number - 1];
	if (table === undefined) throw new Error(t("problem.no-table", { number }));
	return table;
}

/** The cell that arguments name as a corner, its row and column each left out as `usual` has it. */
function cornerArgument(
	table: TableBlock,
	args: Arguments,
	names: CornerNames,
	usual: Corner,
): PressCellIn {
	const row = args[names.row] === undefined ? usual.row : wholeNumber(args, names.row);
	const cells = table.rows[row - 1]?.cells;
	if (cells === undefined) throw new Error(t("problem.no-row", { number: table.number, row }));
	const nearest = Math.max(1, Math.min(usual.column, cells.length));
	const column = args[names.column] === undefined ? nearest : wholeNumber(args, names.column);
	const cell = textCell(table, row, column);
	if (cell === undefined) throw new Error(t("problem.no-column", { row, column }));
	return cell;
}

/** The selected cells of a table, or the one the cursor is in: none when they are in another table. */
function ownCells(table: TableBlock): readonly PressCellIn[] {
	const cursor = cursorCell();
	const selected = selection();
	if (cursor === undefined || cursor.table !== table.number) return [];
	if (!sameWhere(cursor.in ?? null, table.story.where)) return [];
	return selected.kind === "cells" ? selected.cells : [cursor];
}

/** The cells that arguments name: the two corners, or with none given those selected now. */
function namedCells(table: TableBlock, args: Arguments): readonly PressCellIn[] {
	const own = ownCells(table);
	const names = [...Object.values(FROM), ...Object.values(TO)];
	if (own.length > 0 && names.every((name) => args[name] === undefined)) return own;
	const from = cornerArgument(table, args, FROM, own[0] ?? FIRST);
	return [from, cornerArgument(table, args, TO, from)];
}

const selectCells: Command = {
	run(args) {
		const unit = choice(args, "what", { choices: CELL_UNITS, usual: "cell" });
		const table = tableArgument(args);
		const cells = selectedCells(table, namedCells(table, args), unit);
		if (cells !== undefined) select(cells);
	},
};

/** The cell at an end of the row or the column that a cell is in. */
function endCell(table: TableBlock, from: PressCellIn, end: End): PressCellIn | undefined {
	switch (end) {
		case "row-start":
			return textCell(table, from.row, 1);
		case "row-end":
			return textCell(table, from.row, table.rows[from.row - 1]?.cells.length ?? 1);
		case "column-start":
			return columnEnd(table, from, "first");
		case "column-end":
			return columnEnd(table, from, "last");
	}
}

const moveCursor: Command = {
	run(args) {
		const end = requiredChoice(args, "to", ENDS);
		const extend = flag(args, "extend");
		const from = cursorCell();
		if (from === undefined) return;
		const table = tableAround(currentDocument(), from);
		const to = endCell(table, from, end);
		if (to === undefined) return;
		const selected = selection();
		const anchor = selected.kind === "cells" ? selected.anchor : from;
		const cells = extend ? selectedCells(table, [anchor, to], "cell") : undefined;
		select(cells ?? cursorAt({ in: to, paragraph: 1, offset: 0 }));
	},
	disabled: () => cursorCell() === undefined,
};

export const commands: Commands = { [SELECT]: selectCells, [MOVE]: moveCursor };

/** The table that the cursor or the selected cells are in. */
export function tableAtCursor(): TableBlock | undefined {
	const cursor = cursorCell();
	return cursor && tableAround(currentDocument(), cursor);
}

/** What a table covers of a page, in points from the page's top-left corner. */
export interface TableBox {
	readonly table: TableBlock;
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	/** Whether its first row is on the page. */
	readonly isStart: boolean;
}

/** The tables that a page shows, those in cells after the ones around them. */
export function tablesOnPage(page: number): TableBox[] {
	const cells = currentLayout().pages[page]?.cells ?? [];
	return [...Map.groupBy(cells, ({ table }) => table)].map(([table, own]) => ({
		table,
		left: Math.min(...own.map(({ left }) => left)),
		top: Math.min(...own.map(({ top }) => top)),
		right: Math.max(...own.map(({ left, frame }) => left + frame.width)),
		bottom: Math.max(...own.map(({ top, height }) => top + height)),
		isStart: own.some(({ row }) => row === 1),
	}));
}

/** How far outside a table's corner the pointer still shows its handle, which stands there, in CSS pixels. */
const HANDLE_ROOM = 32;

/** The innermost of the tables of a page at a place, in CSS pixels from the page's corner, or beside one's handle. */
export function tableNear(
	boxes: readonly TableBox[],
	{ x, y }: { readonly x: number; readonly y: number },
): TableBlock | undefined {
	const size = pointSize();
	const near = boxes.findLast(({ left, top, right, bottom }) => {
		const isAcross = x >= left * size - HANDLE_ROOM && x <= right * size;
		return isAcross && y >= top * size - HANDLE_ROOM && y <= bottom * size;
	});
	return near?.table;
}

/** Selects a whole table, as a click on its move handle does. */
export function selectTable(session: HeadlessSession, table: TableBlock): void {
	const { number, story } = table;
	const holder = story.where === null ? {} : { in: story.where };
	void runCommand(session, SELECT, { what: "table", table: number, ...holder });
}

/** The Select submenu of the Table menu. */
export function tableSelectMenu(session: HeadlessSession): MenuAction {
	const item = (label: string, what: CellUnit): MenuAction => ({
		label,
		run: () => void runCommand(session, SELECT, { what }),
	});
	return {
		label: t("table-select.menu"),
		submenu: [
			item(t("table-select.cell"), "cell"),
			item(t("table-select.column"), "column"),
			item(t("table-select.row"), "row"),
			item(t("table-select.table"), "table"),
		],
	};
}
