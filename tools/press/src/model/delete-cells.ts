import { type GridCell, gridOf } from "./grid-cells.ts";
import { rowCellsIn } from "./insert-cells.ts";
import { moveContents } from "./move-contents.ts";
import type { TableBlock } from "./stories.ts";
import type { GridArea } from "./table-grid.ts";
import {
	changeRows,
	readTable,
	rowWith,
	withColumnsBefore,
	withColumnWidths,
	withSpan,
} from "./table-parts.ts";
import type { XmlElement } from "./xml.ts";

/** Deletes the rows of an area. */
export function deleteRows(table: TableBlock, { top, bottom }: GridArea): XmlElement {
	return changeRows(table, ({ element: row }, index) =>
		index >= top && index <= bottom ? [] : [row],
	);
}

/** How many of the columns from `left` to `right` an area has. */
function columnsIn(area: GridArea, left: number, right: number): number {
	return Math.max(0, Math.min(right, area.right) - Math.max(left, area.left) + 1);
}

/** What is left of a cell once the columns of an area are deleted: one that spans fewer, or none. */
function leftOfCell({ cell, left, right }: GridCell, area: GridArea): XmlElement[] {
	const deleted = columnsIn(area, left, right);
	if (deleted === 0) return [cell.element];
	return deleted === cell.span ? [] : [withSpan(cell.element, cell.span - deleted)];
}

/** Deletes the columns of an area, the cells that span more than those getting narrower. The other columns keep their widths. */
export function deleteColumns(
	table: TableBlock,
	area: GridArea,
	widths: readonly number[],
): XmlElement {
	const grid = gridOf(table);
	const changed = changeRows(table, (row, index) => {
		const cells = grid[index] ?? [];
		const changes = cells.map((each) => [each.cell.element, leftOfCell(each, area)] as const);
		const before = cells[0]?.left ?? 0;
		const skipped = before - columnsIn(area, 0, before - 1);
		return rowWith(row, new Map(changes)).map((left) =>
			skipped === before ? left : withColumnsBefore(left, skipped),
		);
	});
	return withColumnWidths(
		changed,
		widths.filter((_, column) => column < area.left || column > area.right),
	);
}

/** Deletes the cells of an area, those after them moving along their rows. */
export function deleteCellsAcross(
	table: TableBlock,
	area: GridArea,
	widths: readonly number[],
): XmlElement {
	const changed = changeRows(table, (row, index) => {
		const chosen = rowCellsIn(table, area, index);
		return rowWith(row, new Map(chosen.map(({ cell }) => [cell.element, []])));
	});
	const ends = gridOf(readTable(changed)).map((cells) => (cells.at(-1)?.right ?? 0) + 1);
	return withColumnWidths(changed, widths.slice(0, Math.max(0, ...ends)));
}

/** Moves what the cells under those of an area hold up into them, which leaves the last cells of their columns empty. */
export function deleteCellsUp(table: TableBlock, area: GridArea): XmlElement {
	return moveContents(table, area, (cells, at, chosen) => cells.toSpliced(at, chosen));
}
