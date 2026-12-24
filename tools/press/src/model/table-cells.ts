import { t } from "../text.ts";
import { applyEdit, currentDocument, mode, select, selection } from "./document.ts";
import type { Change } from "./edit-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { isCell, lengthOf, storyAt } from "./places.ts";
import { withoutProperties } from "./properties.ts";
import { cursorAt } from "./selection.ts";
import type { CellPlace } from "./split-table.ts";
import { replaceBlocks, type Story, type TableBlock, type TableRow } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** What a row or cell has of its own that one made from it does not take: its place among merged cells and repeated rows, and its history. */
const NOT_COPIED = [
	...["w:vMerge", "w:cellMerge", "w:cellIns", "w:cellDel"],
	...["w:tblHeader", "w:ins", "w:del", "w:sectPr"],
];

/** The cell that the cursor is in, or undefined outside tables. */
export function cursorCell(): CellPlace | undefined {
	const selected = selection();
	return selected.kind === "text" && isCell(selected.in) ? selected.in : undefined;
}

/** The table that a cell is in. */
function tableAround(document: OpenDocument, { in: around, table }: CellPlace): TableBlock {
	const found = storyAt(document, around ?? null).tables[table - 1];
	if (found === undefined) throw new Error("The cell is in no table");
	return found;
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

/** An element's settings, such as a w:tcPr, as another one takes them. */
function copiedSettings(holder: XmlElement, name: string): XmlElement[] {
	const own = findChild(holder, name);
	return own === undefined ? [] : [withoutProperties(own, ...NOT_COPIED)];
}

/** An empty row formatted like another one. */
function emptyRowLike({ element: row, cells }: TableRow): XmlElement {
	const settings = ["w:tblPrEx", "w:trPr"].flatMap((name) => copiedSettings(row, name));
	const copies = cells.map(({ element: cell, story }) => {
		const paragraph = story.paragraphs[0]?.element ?? element("w:p");
		const empty = element("w:p", {}, copiedSettings(paragraph, "w:pPr"));
		return element("w:tc", {}, [...copiedSettings(cell, "w:tcPr"), empty]);
	});
	return element("w:tr", {}, [...settings, ...copies]);
}

/** Adds a row like the last one below it, the cursor in its first cell. */
function addRow({ pack }: OpenDocument, table: TableBlock, where: CellPlace): Change | undefined {
	const last = table.rows.at(-1);
	if (last === undefined) return undefined;
	const { element: whole, story, rows } = table;
	const longer = withChildren(whole, [...childElements(whole), emptyRowLike(last)]);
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
	if (change === undefined) return;
	applyEdit({ ...change, name: t("change.insert-row"), repeat: goToNextCell });
}

/** Selects the text of the cell before the cursor's; the first cell keeps the cursor. */
export function goToPreviousCell(): void {
	const where = cursorCell();
	const before = where && cellBeside(currentDocument(), where, -1);
	if (before !== undefined) selectCellText(before);
}
