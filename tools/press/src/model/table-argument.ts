import type { PressCellIn } from "@openware/tool-sdk/headless";
import { t } from "../text.ts";
import { wholeNumber } from "./arguments.ts";
import type { Arguments } from "./command.ts";
import { currentDocument } from "./document.ts";
import { storyArgument, tableAround } from "./places.ts";
import type { TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";
import { textCell } from "./table-grid.ts";

/** The table that arguments name, or the one the cursor is in. */
export function tableArgument(args: Arguments): TableBlock {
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

/** The cells of a table's row, from 1. Throws where it has no such row. */
export function rowCells(table: TableBlock, row: number): TableBlock["rows"][number]["cells"] {
	const cells = table.rows[row - 1]?.cells;
	if (cells === undefined) throw new Error(t("problem.no-row", { number: table.number, row }));
	return cells;
}

/** The place of the cell in a row of a table, both from 1. Throws where it has none. */
export function cellOfTable(table: TableBlock, row: number, column: number): PressCellIn {
	rowCells(table, row);
	const cell = textCell(table, row, column);
	if (cell === undefined) throw new Error(t("problem.no-column", { row, column }));
	return cell;
}
