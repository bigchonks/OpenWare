import { currentDocument } from "./document.ts";
import { pointSize } from "./page-scale.ts";
import { tableAround } from "./places.ts";
import { shownLayout } from "./shown-layout.ts";
import type { TableBlock } from "./stories.ts";
import { cursorCell } from "./table-cells.ts";

/** What a table covers of a page, in points from the page's top-left corner. */
export interface TableBox {
	readonly table: TableBlock;
	readonly left: number;
	readonly top: number;
	readonly right: number;
	readonly bottom: number;
	/** Whether its first row is on the page. */
	readonly isStart: boolean;
	/** Whether it ends on the page. */
	readonly isEnd: boolean;
}

/** The tables that a page shows, those in cells after the ones around them. */
export function tablesOnPage(page: number): TableBox[] {
	const { pages } = shownLayout();
	const cells = pages[page]?.cells ?? [];
	const goesOn = (table: TableBlock) =>
		pages[page + 1]?.cells.some((cell) => cell.table === table) ?? false;
	return [...Map.groupBy(cells, ({ table }) => table)].map(([table, own]) => ({
		table,
		left: Math.min(...own.map(({ left }) => left)),
		top: Math.min(...own.map(({ top }) => top)),
		right: Math.max(...own.map(({ left, frame }) => left + frame.width)),
		bottom: Math.max(...own.map(({ top, height }) => top + height)),
		isStart: own.some(({ row }) => row === 1),
		isEnd: own.some(({ row }) => row === table.rows.length) && !goesOn(table),
	}));
}

/** The rows of a table that a page shows, by their numbers: where each starts and how high it is. */
export function rowsOnPage(
	page: number,
	table: TableBlock,
): Map<number, { readonly start: number; readonly length: number }> {
	const cells = shownLayout().pages[page]?.cells.filter((cell) => cell.table === table) ?? [];
	return new Map(cells.map(({ row, top, height }) => [row, { start: top, length: height }]));
}

/** The table that the cursor or the selected cells are in. */
export function tableAtCursor(): TableBlock | undefined {
	const cursor = cursorCell();
	return cursor && tableAround(currentDocument(), cursor);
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
		const isAcross = x >= left * size - HANDLE_ROOM && x <= right * size + HANDLE_ROOM;
		return isAcross && y >= top * size - HANDLE_ROOM && y <= bottom * size + HANDLE_ROOM;
	});
	return near?.table;
}
