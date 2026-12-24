import { shownLayout } from "./shown-layout.ts";
import type { TableBlock } from "./stories.ts";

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
	const cells = shownLayout().pages[page]?.cells ?? [];
	return [...Map.groupBy(cells, ({ table }) => table)].map(([table, own]) => ({
		table,
		left: Math.min(...own.map(({ left }) => left)),
		top: Math.min(...own.map(({ top }) => top)),
		right: Math.max(...own.map(({ left, frame }) => left + frame.width)),
		bottom: Math.max(...own.map(({ top, height }) => top + height)),
		isStart: own.some(({ row }) => row === 1),
	}));
}
