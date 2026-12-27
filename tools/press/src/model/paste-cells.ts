import type { PressCellIn, PressPlace } from "@openware/tool-sdk/headless";
import { changeParagraphs } from "./change-paragraphs.ts";
import type { CopiedPart } from "./copied.ts";
import { cellOver, type Grid, gridOf } from "./grid-cells.ts";
import { withContentOf } from "./move-contents.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { isCell, storyAt, tableAround, wholeRange } from "./places.ts";
import type { TableBlock, TableCell } from "./stories.ts";
import { MOST_ROWS } from "./table-limits.ts";
import { changeRows, readTable, rowWith, withMergesMended } from "./table-parts.ts";
import { currentStamp } from "./tracking.ts";
import { findChild, type XmlElement } from "./xml.ts";

/** A document's package and the place after what was put into it. */
interface PastedCells {
	readonly pack: OfficePackage;
	readonly end: PressPlace;
}

function widthOf(grid: Grid): number {
	return Math.max(0, ...grid.flat().map(({ right }) => right + 1));
}

/** A table with the rows of another one, as wide as it is, above one of its rows. Undefined where they do not fit there. */
function withRowsAbove(table: TableBlock, row: number, source: TableBlock): XmlElement | undefined {
	const isSplitting = table.rows[row]?.cells.some(({ continues }) => continues) ?? true;
	const isAsWide = widthOf(gridOf(table)) === widthOf(gridOf(source));
	const isTooLong = table.rows.length + source.rows.length > MOST_ROWS;
	if (isSplitting || !isAsWide || isTooLong) return undefined;
	const rows = source.rows.map(({ element }) => element);
	return changeRows(table, ({ element }, at) => (at === row ? [...rows, element] : [element]));
}

function isPlain({ element, span }: TableCell): boolean {
	return span === 1 && findChild(element, "w:tcPr/w:vMerge") === undefined;
}

/** A table whose cells from one on hold what those of another table do, or undefined where not each of them has one to go to. */
function withCellsOver(
	table: TableBlock,
	{ row, column }: { readonly row: number; readonly column: number },
	source: TableBlock,
): XmlElement | undefined {
	const grid = gridOf(table);
	const pairs = gridOf(source).flatMap((cells, down) =>
		cells.map(({ cell, left }) => ({
			cell,
			over: cellOver(grid, row + down, column + left)?.cell,
		})),
	);
	const changes = new Map<XmlElement, readonly XmlElement[]>();
	for (const { cell, over } of pairs) {
		if (over === undefined || !isPlain(cell) || !isPlain(over)) return undefined;
		changes.set(over.element, [withContentOf(over, cell)]);
	}
	return changeRows(table, (each) => rowWith(each, changes));
}

/** The place at the end of a cell's text. */
export function endOfCell(document: OpenDocument, cell: PressCellIn): PressPlace {
	const { to, end } = wholeRange(storyAt(document, cell));
	return { in: cell, paragraph: to, offset: end };
}

/**
 * Puts copied cells, a w:tbl made for the document, into the table around a place: whole rows
 * above the row there, and others over the cells from there on. Undefined where they make a table
 * of their own: outside of tables, where they do not fit, and while changes are tracked.
 */
export function pasteIntoTable(
	document: OpenDocument,
	{ in: where }: PressPlace,
	{ unit }: Pick<CopiedPart, "unit">,
	copy: XmlElement,
): PastedCells | undefined {
	if (!isCell(where) || unit === "table" || currentStamp() !== undefined) return undefined;
	const table = tableAround(document, where);
	const source = readTable(copy);
	const row = where.row - 1;
	const column = gridOf(table)[row]?.[where.column - 1]?.left ?? 0;
	const changed =
		unit === "row"
			? withRowsAbove(table, row, source)
			: withCellsOver(table, { row, column }, source);
	if (changed === undefined) return undefined;
	const pack = changeParagraphs(document, new Map([[table, () => withMergesMended(changed)]]));
	const after = openDocument(pack);
	if (unit === "row") {
		const below = { ...where, row: where.row + source.rows.length };
		return { pack, end: { in: below, paragraph: 1, offset: 0 } };
	}
	const last = {
		...where,
		row: where.row + source.rows.length - 1,
		column: where.column + (source.rows.at(-1)?.cells.length ?? 1) - 1,
	};
	return { pack, end: endOfCell(after, last) };
}
