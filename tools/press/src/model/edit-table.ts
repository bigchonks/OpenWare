import type { PressCellIn } from "@openware/tool-sdk/headless";
import { deleteCellsAcross, deleteCellsUp, deleteColumns, deleteRows } from "./delete-cells.ts";
import { currentDocument, selection } from "./document.ts";
import type { Change } from "./edit-text.ts";
import {
	type ColumnWidths,
	type Insertion,
	insertCellsAcross,
	insertCellsDown,
	insertColumns,
	insertRows,
	rowCellsIn,
} from "./insert-cells.ts";
import { mergeCells, wholeCellsArea } from "./merge-cells.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { storyAt, tableAround } from "./places.ts";
import { type CellSelection, cursorAt } from "./selection.ts";
import { type Parts, splitCells } from "./split-cells.ts";
import { splitAbove } from "./split-table.ts";
import { currentLayout } from "./state.ts";
import { type Block, replaceBlocks, type TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";
import {
	areaOfCells,
	type CellUnit,
	type GridArea,
	nearestPlace,
	selectedArea,
	wholeUnit,
} from "./table-grid.ts";
import { checkSize } from "./table-limits.ts";
import { readTable, withColumnWidths, withMergesMended } from "./table-parts.ts";
import { twipsOf } from "./units.ts";
import { childrenNamed, element, findChild, numberAttribute, type XmlElement } from "./xml.ts";

/** The table that a command changes: the one with the cursor. */
export interface TableTarget extends ColumnWidths {
	readonly document: OpenDocument;
	readonly table: TableBlock;
	/** What the selected cells, or the cursor's, cover of its grid. */
	readonly area: GridArea;
	/** What the cursor's cell covers. */
	readonly cursor: GridArea;
	/** The selected cells, or the cursor's. */
	readonly cells: readonly PressCellIn[];
}

/** The widths of a table's columns as they are laid out, or as written for one too deep in others for that, and the room up to the right margin. */
function columnsOf(table: TableBlock): ColumnWidths {
	const frame = currentLayout().tables.get(table)?.frame;
	if (frame === undefined) {
		const written = childrenNamed(findChild(table.element, "w:tblGrid"), "w:gridCol");
		const widths = written.map((column) => numberAttribute(column, "w:w", 0));
		return { widths, most: Number.POSITIVE_INFINITY };
	}
	return { widths: frame.columns.map(twipsOf), most: twipsOf(frame.room - frame.left) };
}

/** The table with the cursor, or undefined when it is in none. */
export function tableTarget(): TableTarget | undefined {
	const where = cursorCell();
	if (where === undefined) return undefined;
	const document = currentDocument();
	const table = tableAround(document, where);
	const selected = selection();
	const cells = selected.kind === "cells" ? selected.cells : [where];
	const area = areaOfCells(table, cells);
	const cursor = areaOfCells(table, [where]);
	if (area === undefined || cursor === undefined) return undefined;
	return { document, table, area, cursor, cells, ...columnsOf(table) };
}

/** The document with another table in place of one, and that table as it then is. */
export function withTable({ document, table }: TableTarget, changed: XmlElement) {
	const { story, element: before, number } = table;
	const root = replaceBlocks(story, new Map([[before, [withMergesMended(changed)]]]));
	const pack = withPart(document.pack, story.part, root);
	const after = storyAt(openDocument(pack), story.where).tables[number - 1];
	return { pack, after };
}

/** A change to a table after which the cells of an area are selected. */
function selecting(target: TableTarget, changed: XmlElement, area: GridArea): Change {
	const { pack, after } = withTable(target, changed);
	const selected = after && selectedArea(after, area);
	if (selected === undefined) throw new Error("The table has no such cells");
	return { pack, selection: selected };
}

/** A change to a table after which the cursor is in the cell at a row and a column, or the last ones. Without rows left, it deletes the table. */
function placing(target: TableTarget, changed: XmlElement, row: number, column: number): Change {
	if (readTable(changed).rows.length === 0) return deleteTable(target);
	const { pack, after } = withTable(target, changed);
	const place = after && nearestPlace(after, row, column);
	if (place === undefined) throw new Error("The table has no such cell");
	return { pack, selection: cursorAt({ in: place, paragraph: 1, offset: 0 }) };
}

/** Inserts rows and selects them. */
export function rowsInserted(target: TableTarget, place: Insertion): Change {
	const { table, widths } = target;
	const { at, count } = place;
	checkSize(table.rows.length + count, widths.length);
	const area = { top: at, bottom: at + count - 1, left: 0, right: widths.length };
	return selecting(target, insertRows(table, place), area);
}

/** Inserts columns and selects them. */
export function columnsInserted(target: TableTarget, place: Insertion): Change {
	const { table, widths } = target;
	const { at, count } = place;
	checkSize(table.rows.length, widths.length + count);
	const area = { top: 0, bottom: table.rows.length, left: at, right: at + count - 1 };
	return selecting(target, insertColumns(table, place, target), area);
}

/** Inserts empty cells where the selected ones are, which move along their rows or down their columns, and selects them. */
export function cellsInserted(target: TableTarget, shift: "right" | "down"): Change {
	const { table, area, widths } = target;
	if (shift === "down") {
		checkSize(table.rows.length + area.bottom - area.top + 1, widths.length);
		return selecting(target, insertCellsDown(table, area), area);
	}
	const added = table.rows.map((_, row) =>
		rowCellsIn(table, area, row).reduce((total, { cell }) => total + cell.span, 0),
	);
	checkSize(table.rows.length, widths.length + Math.max(...added));
	return selecting(target, insertCellsAcross(table, area, widths), area);
}

/** Deletes the rows of the selected cells. The cursor keeps its column. */
export function rowsDeleted(target: TableTarget): Change {
	const { table, area, cursor } = target;
	return placing(target, deleteRows(table, area), area.top, cursor.left);
}

/** Deletes the columns of the selected cells. The cursor keeps its row. */
export function columnsDeleted(target: TableTarget): Change {
	const { table, area, cursor, widths } = target;
	return placing(target, deleteColumns(table, area, widths), cursor.top, area.left);
}

/** Deletes the selected cells, those after them moving along their rows or up their columns. */
export function cellsDeleted(target: TableTarget, shift: "left" | "up"): Change {
	const { table, area, widths } = target;
	const changed =
		shift === "up" ? deleteCellsUp(table, area) : deleteCellsAcross(table, area, widths);
	return placing(target, changed, area.top, area.left);
}

/** Makes one cell of the selected ones and selects it. */
export function cellsMerged(target: TableTarget): Change {
	const { table, widths } = target;
	const area = wholeCellsArea(table, target.area);
	return selecting(target, withColumnWidths(mergeCells(table, area), widths), area);
}

/** Splits each of the selected cells, or the one that they are merged into before, and selects the parts. */
export function cellsSplit(target: TableTarget, parts: Parts, isMerged: boolean): Change {
	const { table, widths, cells } = target;
	const around = isMerged ? wholeCellsArea(table, target.area) : target.area;
	const before = isMerged ? readTable(mergeCells(table, around)) : table;
	const areas = isMerged ? [around] : cells.flatMap((cell) => areaOfCells(table, [cell]) ?? []);
	const split = splitCells(before, { areas, around }, { ...parts, widths });
	return selecting(target, split.table, split.area);
}

/** Splits a table above the cursor's row and puts the cursor in the paragraph that is then between the parts, or above the table for its first row. */
export function tableSplit({ document, table }: TableTarget): Change {
	const cell = cursorCell();
	if (cell === undefined) throw new Error("The cursor is in no table");
	const { pack, paragraph } = splitAbove(document, cell, []);
	return { pack, selection: cursorAt({ in: table.story.where, paragraph, offset: 0 }) };
}

/** Deletes a table and puts the cursor in the paragraph after it. */
export function deleteTable({ document, table }: Pick<TableTarget, "document" | "table">): Change {
	const { story } = table;
	const isParagraph = ({ kind }: Block) => kind === "paragraph";
	const at = story.blocks.indexOf(table);
	const isFollowed = story.blocks.slice(at + 1).some(isParagraph);
	const rest = isFollowed ? [] : [element("w:p")];
	const root = replaceBlocks(story, new Map([[table.element, rest]]));
	return {
		pack: withPart(document.pack, story.part, root),
		selection: cursorAt({
			in: story.where,
			paragraph: story.blocks.slice(0, at).filter(isParagraph).length + 1,
			offset: 0,
		}),
	};
}

/** What selected cells are the whole of: rows, columns, their table, or none of these. */
export function selectedUnit({ cells, head }: CellSelection): CellUnit {
	return wholeUnit(tableAround(currentDocument(), head), cells);
}

/** What Backspace does to selected cells that are whole rows, whole columns or a whole table, or undefined for others. */
export function wholeCellsDeleted(selected: CellSelection): Change | undefined {
	const target = tableTarget();
	if (target === undefined) return undefined;
	switch (selectedUnit(selected)) {
		case "table":
			return deleteTable(target);
		case "row":
			return rowsDeleted(target);
		case "column":
			return columnsDeleted(target);
		case "cell":
			return undefined;
	}
}
