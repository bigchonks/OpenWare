import type { CellSide } from "./cell-sides.ts";
import { currentDocument, isReadOnly } from "./document.ts";
import { editedHeader, headerAround } from "./edited-header.ts";
import { cellOver, gridOf } from "./grid-cells.ts";
import { isSameHeader } from "./header-place.ts";
import type { PagePoint } from "./hit-test.ts";
import type { PlacedCell } from "./layout.ts";
import { shownLayout } from "./shown-layout.ts";

/** Whether a value is from one on for some length. */
export function isBetween(value: number, from: number, length: number): boolean {
	return value >= from && value <= from + length;
}

/** The cells of the page under a point whose borders the pointer can change: those in the text that is edited, and none under an object. */
export function pointedCells(point: PagePoint): readonly PlacedCell[] {
	const page = shownLayout().pages[point.page];
	if (page === undefined || isReadOnly()) return [];
	const isCovered = page.objects.some(({ left, top, drawing }) => {
		return isBetween(point.x, left, drawing.width) && isBetween(point.y, top, drawing.height);
	});
	if (isCovered) return [];
	const edited = editedHeader();
	const document = currentDocument();
	return page.cells.filter(({ table }) =>
		isSameHeader(headerAround(document, table.story.where), edited),
	);
}

/** The sides at which a cell ends, and not those where one merged down goes on. */
export function endingSides({
	table,
	row,
	column,
}: Pick<PlacedCell, "table" | "row" | "column">): CellSide[] {
	const grid = gridOf(table);
	const own = grid[row - 1]?.[column - 1];
	const comesFromAbove = own?.cell.continues ?? false;
	const goesOnBelow = (own && cellOver(grid, row, own.left)?.cell.continues) ?? false;
	return [
		"left",
		"right",
		...(comesFromAbove ? [] : (["top"] as const)),
		...(goesOnBelow ? [] : (["bottom"] as const)),
	];
}
