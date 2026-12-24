import { t } from "../text.ts";
import { applyEdit, currentDocument, mode, select, selection } from "./document.ts";
import type { Change } from "./edit-text.ts";
import { insertRows } from "./insert-cells.ts";
import type { OpenDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { isCell, lengthOf, storyAt, tableAround } from "./places.ts";
import { cursorAt, cursorPlace } from "./selection.ts";
import type { CellPlace } from "./split-table.ts";
import { replaceBlocks, type Story, type TableBlock } from "./stories.ts";

/** The cell that the cursor is in, or undefined outside tables. */
export function cursorCell(): CellPlace | undefined {
	const where = cursorPlace(selection())?.in ?? null;
	return isCell(where) ? where : undefined;
}

/** The text of the cell a step from one, left to right and then down, or undefined past the table's ends. */
function cellBeside(document: OpenDocument, where: CellPlace, step: 1 | -1): Story | undefined {
	const stories = tableAround(document, where)
		.rows.flatMap((row) => row.cells)
		.filter((cell) => !cell.continues)
		.map((cell) => cell.story);
	return stories[stories.indexOf(storyAt(document, where)) + step];
}

/** Selects all that a cell holds. */
function selectCellText({ where, paragraphs }: Story): void {
	const last = paragraphs.at(-1);
	if (last === undefined) return;
	select({
		kind: "text",
		in: where,
		anchor: { paragraph: 1, offset: 0 },
		head: { paragraph: last.number, offset: lengthOf(last) },
	});
}

/** Adds a row like the last one below it, the cursor in its first cell. */
function addRow({ pack }: OpenDocument, table: TableBlock, where: CellPlace): Change {
	const { element: whole, story, rows } = table;
	const longer = insertRows(table, { at: rows.length, count: 1, like: rows.length - 1 });
	const cell = { ...where, row: rows.length + 1, column: 1 };
	return {
		pack: withPart(pack, story.part, replaceBlocks(story, new Map([[whole, [longer]]]))),
		selection: cursorAt({ in: cell, paragraph: 1, offset: 0 }),
	};
}

/** Selects the text of the cell after the cursor's, or in the table's last cell adds a row. */
export function goToNextCell(): void {
	const where = cursorCell();
	if (where === undefined) return;
	const document = currentDocument();
	const next = cellBeside(document, where, 1);
	if (next !== undefined) {
		selectCellText(next);
		return;
	}
	if (mode() === "Viewing") return;
	const change = addRow(document, tableAround(document, where), where);
	applyEdit({ ...change, name: t("change.insert-row"), repeat: goToNextCell });
}

/** Selects the text of the cell before the cursor's; the first cell keeps the cursor. */
export function goToPreviousCell(): void {
	const where = cursorCell();
	const before = where && cellBeside(currentDocument(), where, -1);
	if (before !== undefined) selectCellText(before);
}
