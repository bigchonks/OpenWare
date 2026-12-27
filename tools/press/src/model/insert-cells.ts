import { cellOver, type GridCell, gridOf } from "./grid-cells.ts";
import { moveContents } from "./move-contents.ts";
import type { TableBlock } from "./stories.ts";
import type { GridArea } from "./table-grid.ts";
import {
	changeRows,
	emptyCellLike,
	emptyRowLike,
	readTable,
	rowWith,
	sumOf,
	withColumnsBefore,
	withColumnWidths,
	withSpan,
} from "./table-parts.ts";
import type { XmlElement } from "./xml.ts";

/** Where rows or columns go: before the one with a place from 0, or after the last. */
export interface Insertion {
	readonly at: number;
	readonly count: number;
	/** The row or column, from 0, that they are formatted like, which is beside them. */
	readonly like: number;
}

/** The widths of a table's columns in twips. */
export interface ColumnWidths {
	readonly widths: readonly number[];
	/** How wide the table can be before it passes the right margin. */
	readonly most: number;
}

/** Inserts empty rows, which a merged cell that they come inside of goes on through. */
export function insertRows(table: TableBlock, { at, count, like }: Insertion): XmlElement {
	const grid = gridOf(table);
	const template = table.rows[like];
	if (template === undefined) return table.element;
	const goesOn = ({ left }: GridCell) => cellOver(grid, at, left)?.cell.continues ?? false;
	const added = Array.from({ length: count }, () =>
		emptyRowLike(template, grid[like] ?? [], goesOn),
	);
	return changeRows(table, ({ element: row }, index) => {
		if (index === at) return [...added, row];
		return at === table.rows.length && index === at - 1 ? [row, ...added] : [row];
	});
}

/** Widths made smaller in proportion, so that they add up to `total`. */
function shrunk(widths: readonly number[], total: number): number[] {
	const scale = total / sumOf(widths);
	const edge = (count: number) => Math.round(sumOf(widths.slice(0, count)) * scale);
	return widths.map((_, at) => Math.max(1, edge(at + 1) - edge(at)));
}

/** The widths of the columns once some are inserted, in which a table that would pass the right margin stays as wide as it was. */
function widthsWith({ widths, most }: ColumnWidths, { at, count, like }: Insertion): number[] {
	const added = Array.from({ length: count }, () => widths[like] ?? 0);
	const longer = widths.toSpliced(at, 0, ...added);
	return sumOf(longer) > most ? shrunk(longer, sumOf(widths)) : longer;
}

/** The empty cells that a row gets beside one of its own, with that one. */
function besideCell({ cell, right }: GridCell, { at, count }: Insertion): XmlElement[] {
	const added = Array.from({ length: count }, () => withSpan(emptyCellLike(cell), 1));
	return right < at ? [cell.element, ...added] : [...added, cell.element];
}

/** Inserts empty columns, which make a cell that spans their place wider. A row that ends before it stays as it is. */
export function insertColumns(
	table: TableBlock,
	place: Insertion,
	columns: ColumnWidths,
): XmlElement {
	const { at, count, like } = place;
	const grid = gridOf(table);
	const changed = changeRows(table, (row, index) => {
		const cells = grid[index] ?? [];
		const before = cells[0]?.left ?? 0;
		if (at < before) return [withColumnsBefore(row.element, before + count)];
		const across = cells.find(({ left, right }) => left < at && at <= right);
		if (across !== undefined) {
			const { element: cell, span } = across.cell;
			return rowWith(row, new Map([[cell, [withSpan(cell, span + count)]]]));
		}
		const beside = [cellOver(grid, index, like), cellOver(grid, index, at - 1)];
		const neighbour = beside.find((each) => each !== undefined);
		if (neighbour === undefined) return [row.element];
		return rowWith(row, new Map([[neighbour.cell.element, besideCell(neighbour, place)]]));
	});
	return withColumnWidths(changed, widthsWith(columns, place));
}

/** The cells of a row, from 0, that reach into an area. */
export function rowCellsIn(table: TableBlock, area: GridArea, row: number): GridCell[] {
	if (row < area.top || row > area.bottom) return [];
	const cells = gridOf(table)[row] ?? [];
	return cells.filter(({ left, right }) => left <= area.right && right >= area.left);
}

/** Inserts as many empty cells before those of an area, which move along their rows. */
export function insertCellsAcross(
	table: TableBlock,
	area: GridArea,
	widths: readonly number[],
): XmlElement {
	const changed = changeRows(table, (row, index) => {
		const chosen = rowCellsIn(table, area, index).map(({ cell }) => cell);
		const [first] = chosen;
		if (first === undefined) return [row.element];
		const moved = [...chosen.map(emptyCellLike), first.element];
		return rowWith(row, new Map([[first.element, moved]]));
	});
	const ends = gridOf(readTable(changed)).map((cells) => (cells.at(-1)?.right ?? 0) + 1);
	const missing = Math.max(0, Math.max(...ends) - widths.length);
	const added = Array.from({ length: missing }, () => widths.at(-1) ?? 0);
	return withColumnWidths(changed, [...widths, ...added]);
}

/** Moves what the cells of an area and those under them hold down their columns, into rows added at the bottom. */
export function insertCellsDown(table: TableBlock, area: GridArea): XmlElement {
	const { length } = table.rows;
	const count = area.bottom - area.top + 1;
	const longer = readTable(insertRows(table, { at: length, count, like: length - 1 }));
	return moveContents(longer, area, (cells, at, chosen) => {
		const empty = Array.from({ length: chosen }, () => undefined);
		return [...cells.slice(0, at), ...empty, ...cells.slice(at)];
	});
}
