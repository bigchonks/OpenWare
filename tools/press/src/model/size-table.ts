import { hasNoTable } from "./change-table.ts";
import { currentDocument, selection } from "./document.ts";
import { type TableTarget, withTable } from "./edit-table.ts";
import type { Change } from "./edit-text.ts";
import type { GridCell } from "./grid-cells.ts";
import { rowCellsIn } from "./insert-cells.ts";
import type { RowHeight } from "./layout.ts";
import { tableAround } from "./places.ts";
import { withoutProperties, withProperty } from "./properties.ts";
import { currentLayout } from "./state.ts";
import type { TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";
import type { TableFrame } from "./table-frame.ts";
import type { GridArea } from "./table-grid.ts";
import { changeRows, sumOf, type WidthWriter, withColumnWidths } from "./table-parts.ts";
import { type AutoFit, scaledWidths, widthElement } from "./table-widths.ts";
import { twipsOf } from "./units.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** How far apart lengths can be that count as the same, in points: a grid is written in whole twips. */
const ROUNDING = 0.1;

/** The height of rows and the width of columns in points, undefined for one that stays. */
export interface CellSize {
	readonly height: number | undefined;
	readonly width: number | undefined;
}

/** A table as it is laid out. */
export interface LaidOutTable {
	/** How far its left edge is from its page's, in points. */
	readonly left: number;
	readonly frame: TableFrame;
	readonly heights: readonly RowHeight[];
}

/** How a table is laid out, or undefined for one too deep in others to be. */
function laidOutTable(table: TableBlock): LaidOutTable | undefined {
	const placed = currentLayout().tables.get(table);
	if (placed === undefined) return undefined;
	const heights = table.rows.map((_, row) => placed.heights.get(row) ?? { height: 0, needed: 0 });
	return { left: placed.left, frame: placed.frame, heights };
}

/** How the table with the cursor is laid out, or undefined outside tables and in one too deep in others for that. */
export function cursorLayout(): LaidOutTable | undefined {
	const where = cursorCell();
	return where && laidOutTable(tableAround(currentDocument(), where));
}

/** Whether the cursor is in no table whose sizes can change. */
export function hasNoSizes(): boolean {
	return hasNoTable() || cursorLayout() === undefined;
}

export function layoutOf({ table }: TableTarget): LaidOutTable {
	const found = laidOutTable(table);
	if (found === undefined) throw new Error("The table is not laid out");
	return found;
}

/** The change that puts a table of the same cells in place of one. What is selected stays so. */
export function keepingSelection(target: TableTarget, changed: XmlElement): Change {
	return { pack: withTable(target, changed).pack, selection: selection() };
}

/** What the selected cells cover, or all of the table with only the cursor in it. */
function sharingArea({ table, area, widths }: TableTarget): GridArea {
	if (selection().kind === "cells") return area;
	return { top: 0, bottom: table.rows.length - 1, left: 0, right: widths.length - 1 };
}

/** A row that is at least some twips high, or for none as high as its text needs. */
function withHeight(row: XmlElement, twips: number): XmlElement {
	const before = findChild(row, "w:trPr") ?? element("w:trPr");
	const own =
		twips === 0
			? withoutProperties(before, "w:trHeight")
			: withProperty(before, element("w:trHeight", { "w:val": twips }));
	const others = childElements(row).filter(({ name }) => name !== "w:trPr");
	const exceptions = others.filter(({ name }) => name === "w:tblPrEx");
	const cells = others.filter(({ name }) => name !== "w:tblPrEx");
	return withChildren(row, [...exceptions, ...(own.children.length === 0 ? [] : [own]), ...cells]);
}

/** A table with rows at least as many twips high as `heightOf` tells for the place of each, undefined for one that stays. */
export function withRowHeights(
	table: TableBlock,
	heightOf: (row: number) => number | undefined,
): XmlElement {
	return changeRows(table, ({ element: row }, index) => {
		const twips = heightOf(index);
		return [twips === undefined ? row : withHeight(row, twips)];
	});
}

/** The same height for the rows of an area. */
function heightIn({ top, bottom }: GridArea, twips: number) {
	return (row: number) => (row >= top && row <= bottom ? twips : undefined);
}

/** What writes every width of a table as an AutoFit choice asks for. */
export function widthWriter(autofit: AutoFit): WidthWriter {
	return {
		table: (own, twips) => withProperty(own, widthElement("w:tblW", autofit, { twips, share: 1 })),
		cell: (own, twips, share) =>
			withProperty(own, widthElement("w:tcW", autofit, { twips, share })),
	};
}

/** The cells of a table that reach into an area. */
export function cellsIn(table: TableBlock, area: GridArea): GridCell[] {
	return table.rows.flatMap((_, row) => rowCellsIn(table, area, row));
}

/** The widths, by their columns, of those that a cell `twips` wide spans and that have none in `set` yet, which share what the others leave of it. */
function sharedWidths(
	widths: readonly number[],
	set: ReadonlyMap<number, number>,
	{ left, right }: GridCell,
	twips: number,
): (readonly [column: number, width: number])[] {
	const spanned = [...widths.entries()].slice(left, right + 1);
	const open = spanned.filter(([column]) => !set.has(column));
	const rest = twips - sumOf(spanned.map(([column]) => set.get(column) ?? 0));
	if (rest <= 0) return [];
	const own = open.map(([, width]) => width);
	const shared = scaledWidths(own, rest);
	return open.map(([column, width], at) => [column, shared[at] ?? width]);
}

/** The widths of a table's columns once some of its cells are `twips` wide, those that span the fewest columns first. */
function widthsWith(
	widths: readonly number[],
	cells: readonly GridCell[],
	twips: number,
): number[] {
	const set = new Map<number, number>();
	const narrowFirst = [...cells].sort((one, other) => one.cell.span - other.cell.span);
	for (const cell of narrowFirst) {
		for (const [column, width] of sharedWidths(widths, set, cell, twips)) set.set(column, width);
	}
	return widths.map((width, column) => set.get(column) ?? width);
}

/** Sets the height of the rows and the width of the columns of the selected cells, or of the cursor's. The table grows or shrinks with them. */
export function cellsSized(target: TableTarget, { height, width }: CellSize): Change {
	const { table, area, widths } = target;
	const tall =
		height === undefined ? table.element : withRowHeights(table, heightIn(area, twipsOf(height)));
	if (width === undefined) return keepingSelection(target, tall);
	const changed = widthsWith(widths, cellsIn(table, area), twipsOf(width));
	return keepingSelection(target, withColumnWidths(tall, changed, widthWriter("fixed")));
}

/** Sets what a table's columns get their widths from. */
export function tableFitted(target: TableTarget, autofit: AutoFit): Change {
	const { table, widths } = target;
	const { frame } = layoutOf(target);
	const columns = autofit === "window" ? scaledWidths(widths, twipsOf(frame.room)) : widths;
	const { table: tableWidth, cell } = widthWriter(autofit);
	const layout = element("w:tblLayout", { "w:type": autofit === "fixed" ? "fixed" : "autofit" });
	const writer: WidthWriter = {
		table: (own, twips) => withProperty(tableWidth(own, twips), layout),
		cell,
	};
	return keepingSelection(target, withColumnWidths(table.element, columns, writer));
}

/** Makes the selected rows, or all of them, equally high, together as high as before unless the text of one needs more than its share. */
export function rowsDistributed(target: TableTarget): Change {
	const area = sharingArea(target);
	const rows = layoutOf(target).heights.slice(area.top, area.bottom + 1);
	const share = sumOf(rows.map(({ height }) => height)) / rows.length;
	const needed = Math.max(...rows.map((row) => row.needed));
	const height = twipsOf(Math.max(share, needed));
	return keepingSelection(target, withRowHeights(target.table, heightIn(area, height)));
}

/** Makes the selected columns, or all of them, equally wide, together as wide as before. A table that follows the window goes on doing so. */
export function columnsDistributed(target: TableTarget): Change {
	const { table, widths } = target;
	const { left, right } = sharingArea(target);
	const chosen = widths.slice(left, right + 1);
	const shared = scaledWidths(
		chosen.map(() => 1),
		sumOf(chosen),
	);
	const changed = widths.toSpliced(left, chosen.length, ...shared);
	const autofit = layoutOf(target).frame.autofit === "window" ? "window" : "fixed";
	return keepingSelection(target, withColumnWidths(table.element, changed, widthWriter(autofit)));
}

/** The first of some lengths where all are the same, or null. */
function sameLength(lengths: readonly number[]): number | null {
	const [first] = lengths;
	const isSame = Math.max(...lengths) - Math.min(...lengths) <= ROUNDING;
	return first !== undefined && isSame ? first : null;
}

/** The height of the rows and the width of the columns of the selected cells, or of the cursor's, null where they differ. */
export function shownSize(target: TableTarget): Record<keyof CellSize, number | null> {
	const { table, area } = target;
	const { frame, heights } = layoutOf(target);
	const widths = cellsIn(table, area).map(({ left, right }) =>
		sumOf(frame.columns.slice(left, right + 1)),
	);
	return {
		height: sameLength(heights.slice(area.top, area.bottom + 1).map(({ height }) => height)),
		width: sameLength(widths),
	};
}
