import { cellOver, type GridCell, gridOf } from "./grid-cells.ts";
import { withoutProperties } from "./properties.ts";
import type { TableBlock, TableRow } from "./stories.ts";
import type { GridArea } from "./table-grid.ts";
import { checkCount, checkSize, MOST_COLUMNS } from "./table-limits.ts";
import {
	changeChildren,
	changeRows,
	emptyCellLike,
	type Merge,
	rowWith,
	sumOf,
	withColumnsBefore,
	withColumnWidths,
	withMerge,
	withSpan,
} from "./table-parts.ts";
import { childrenNamed, element, numberAttribute, type XmlElement } from "./xml.ts";

/** How many columns and rows each cell is split into. */
export interface Parts {
	readonly columns: number;
	readonly rows: number;
}

/** How far a new edge may be from one that the grid has, in twips, for the cells to share that one. */
const EDGE_REACH = 10;

/** The history of a row, which one made from it does not take. */
const HISTORY = ["w:ins", "w:del", "w:trPrChange"];

function range(count: number): number[] {
	return Array.from({ length: count }, (_, at) => at);
}

// Columns: every edge of the grid by its distance from the table's side, in twips.

/** The left edge of each column, and the right edge of the last one. A column that a cell spans has some width, though the file gives it none. */
function edgesOf(table: TableBlock, widths: readonly number[]): number[] {
	const ends = gridOf(table).map((cells) => (cells.at(-1)?.right ?? 0) + 1);
	const count = ends.reduce((most, end) => Math.max(most, end), widths.length);
	const edges = [0];
	for (const column of range(count)) {
		edges.push((edges[column] ?? 0) + Math.max(1, Math.round(widths[column] ?? 1)));
	}
	return edges;
}

/** The edges between and around the columns that the cells from one edge to another are split into. */
function edgesBetween(
	edges: readonly number[],
	{ from, to }: { readonly from: number; readonly to: number },
	columns: number,
): number[] {
	const step = (to - from) / columns;
	checkCount(columns, to - from);
	const reach = Math.min(EDGE_REACH, step / 3);
	const inner = range(columns - 1).map((at) => {
		const exact = from + step * (at + 1);
		return edges.find((edge) => Math.abs(edge - exact) <= reach) ?? Math.round(exact);
	});
	return [from, ...inner, to];
}

/** The columns of the table once its cells are split. */
interface SplitColumns {
	readonly widths: readonly number[];
	/** The new column, from 0, that starts where an old one did, or at its end for the one after the last. */
	readonly startOf: (column: number) => number;
	/** The new columns that a split cell's parts start at, and the one after the last part. */
	readonly startsIn: (area: GridArea) => readonly number[];
}

function splitColumns(
	table: TableBlock,
	areas: readonly GridArea[],
	{ columns, widths }: { readonly columns: number; readonly widths: readonly number[] },
): SplitColumns {
	const before = edgesOf(table, widths);
	const keyOf = ({ left, right }: GridArea) => `${left}-${right}`;
	const found = new Map<string, readonly number[]>();
	let edges: readonly number[] = before;
	for (const area of areas) {
		if (found.has(keyOf(area))) continue;
		const sides = { from: before[area.left] ?? 0, to: before[area.right + 1] ?? 0 };
		const own = edgesBetween(edges, sides, columns);
		found.set(keyOf(area), own);
		edges = [...new Set([...edges, ...own])].sort((one, other) => one - other);
		checkCount(edges.length - 1, MOST_COLUMNS);
	}
	const places = new Map(edges.map((edge, at) => [edge, at]));
	const placeOf = (edge: number | undefined) => places.get(edge ?? 0) ?? 0;
	return {
		widths: edges.slice(1).map((edge, at) => edge - (edges[at] ?? 0)),
		startOf: (column) => placeOf(before[column]),
		startsIn: (area) => (found.get(keyOf(area)) ?? []).map(placeOf),
	};
}

// Rows: each one becomes as many as the parts of its cells that start in it need.

/** How many of the parts that a cell is split into start in one of its rows, both from 0. */
function partsStarting({ top, bottom }: GridArea, row: number, rows: number): number {
	const before = (at: number) => Math.ceil((at * rows) / (bottom - top + 1));
	return before(row - top + 1) - before(row - top);
}

/** The rows that take the place of one. */
interface SplitRow {
	/** How many rows of the new table are before them. */
	readonly first: number;
	/** Where each starts, as a share of the old row's height, from 0 up. */
	readonly starts: readonly number[];
}

function rowsOf({ top, bottom }: GridArea): number[] {
	return range(bottom - top + 1).map((at) => top + at);
}

/** Checks the size that a table gets at the least, before anything is made for each new row. */
function checkRows(table: TableBlock, areas: readonly GridArea[], { columns, rows }: Parts): void {
	const counts = table.rows.map(() => 1);
	for (const area of areas) {
		for (const row of rowsOf(area)) {
			counts[row] = Math.max(counts[row] ?? 1, partsStarting(area, row, rows));
		}
	}
	checkSize(sumOf(counts), columns);
}

function splitRows(table: TableBlock, areas: readonly GridArea[], rows: number): SplitRow[] {
	const starts = table.rows.map(() => new Set([0]));
	for (const area of areas) {
		for (const row of rowsOf(area)) {
			const count = partsStarting(area, row, rows);
			for (const at of range(count)) starts[row]?.add(at / count);
		}
	}
	let first = 0;
	return starts.map((own) => {
		const row = { first, starts: [...own].sort((one, other) => one - other) };
		first += own.size;
		return row;
	});
}

/** A cell to split: its area, and which rows of the new table its parts start in. */
interface SplitCell {
	readonly area: GridArea;
	readonly starts: ReadonlySet<number>;
	/** The row of the new table after its last one. */
	readonly end: number;
}

/** The rows that take the place of one of the old table. */
function rowsAt(split: readonly SplitRow[], row: number): SplitRow {
	const found = split[row];
	if (found === undefined) throw new Error("The table has no such row");
	return found;
}

/** The row of the new table after those that take the place of an old one. */
function endOf({ first, starts }: SplitRow): number {
	return first + starts.length;
}

function splitCell(area: GridArea, split: readonly SplitRow[], rows: number): SplitCell {
	const starts = rowsOf(area).flatMap((row) => {
		const count = partsStarting(area, row, rows);
		const parts = new Set(range(count).map((at) => at / count));
		const { first, starts: all } = rowsAt(split, row);
		return all.flatMap((start, at) => (parts.has(start) ? [first + at] : []));
	});
	return { area, starts: new Set(starts), end: endOf(rowsAt(split, area.bottom)) };
}

/** What the parts of a split cell in a row of the new table are of cells merged down. */
function mergeOfPart({ starts, end }: SplitCell, row: number): Merge {
	if (!starts.has(row)) return "continue";
	return row + 1 === end || starts.has(row + 1) ? undefined : "restart";
}

/** The parts of a split cell in a row of the new table, the first of all with what it held. */
function partsIn(
	{ cell }: GridCell,
	split: SplitCell,
	{ row, isFirst, columns }: { row: number; isFirst: boolean; columns: SplitColumns },
): XmlElement[] {
	const starts = columns.startsIn(split.area);
	const merge = mergeOfPart(split, row);
	return starts.slice(1).map((end, at) => {
		const isKept = isFirst && at === 0;
		const part = isKept ? cell.element : emptyCellLike(cell);
		return withMerge(withSpan(part, end - (starts[at] ?? 0)), merge);
	});
}

/** A cell that is not split, in one of the rows that take the place of its own: it goes on through them all. */
function keptCell(
	{ cell, left, right }: GridCell,
	{ at, count, columns }: { at: number; count: number; columns: SplitColumns },
): XmlElement {
	const span = columns.startOf(right + 1) - columns.startOf(left);
	if (at > 0) return withMerge(withSpan(emptyCellLike(cell), span), "continue");
	const wide = withSpan(cell.element, span);
	return count === 1 || cell.continues ? wide : withMerge(wide, "restart");
}

/** A row's settings with its height shared out among the rows that take its place. */
function withHeightShare(row: XmlElement, share: number): XmlElement {
	return changeChildren(row, "w:trPr", (own) =>
		changeChildren(own, "w:trHeight", (height) => {
			const twips = Math.round(numberAttribute(height, "w:val", 0) * share);
			return { ...height, attributes: { ...height.attributes, "w:val": String(twips) } };
		}),
	);
}

/** A row that comes after the first of those that take the place of one. */
function laterRow({ element: row }: TableRow, cells: readonly XmlElement[]): XmlElement {
	const settings = childrenNamed(row, "w:trPr").map((own) => withoutProperties(own, ...HISTORY));
	return element("w:tr", {}, [...childrenNamed(row, "w:tblPrEx"), ...settings, ...cells]);
}

/** A table once cells are split, and what their parts cover of it. */
export interface SplitTable {
	readonly table: XmlElement;
	readonly area: GridArea;
}

/** How a table is split: its new columns and rows, and which of its cells are split. */
interface SplitPlan {
	readonly columns: SplitColumns;
	readonly rows: readonly SplitRow[];
	readonly cells: ReadonlyMap<GridCell, SplitCell>;
}

/** Which cells to split, by what each covers, and an area that they are all in. */
interface ChosenCells {
	readonly areas: readonly GridArea[];
	readonly around: GridArea;
}

function planOf(
	table: TableBlock,
	areas: readonly GridArea[],
	{ columns: count, rows: rowCount, widths }: Parts & { readonly widths: readonly number[] },
): SplitPlan {
	const columns = splitColumns(table, areas, { columns: count, widths });
	checkRows(table, areas, { columns: columns.widths.length, rows: rowCount });
	const rows = splitRows(table, areas, rowCount);
	const grid = gridOf(table);
	const cells = areas.flatMap((area) => {
		const split = splitCell(area, rows, rowCount);
		return rowsOf(area).flatMap((row) => {
			const found = cellOver(grid, row, area.left);
			return found === undefined ? [] : [[found, split] as const];
		});
	});
	return { columns, rows, cells: new Map(cells) };
}

/** What takes the place of a cell of a row in one of the rows that take the place of that. */
function cellsFor(
	cell: GridCell,
	{ columns, rows, cells }: SplitPlan,
	{ row, at }: { readonly row: number; readonly at: number },
): XmlElement[] {
	const { first, starts } = rowsAt(rows, row);
	const split = cells.get(cell);
	if (split === undefined) return [keptCell(cell, { at, count: starts.length, columns })];
	const isFirst = at === 0 && row === split.area.top;
	return partsIn(cell, split, { row: first + at, isFirst, columns });
}

/** The rows that take the place of one, which starts after a number of columns. */
function rowsFor(row: TableRow, index: number, own: readonly GridCell[], plan: SplitPlan) {
	const { starts } = rowsAt(plan.rows, index);
	const before = own[0]?.left ?? 0;
	return starts.flatMap((start, at) => {
		const cells = own.map(
			(each) => [each.cell.element, cellsFor(each, plan, { row: index, at })] as const,
		);
		const made =
			at === 0
				? rowWith(row, new Map(cells))
				: [
						laterRow(
							row,
							cells.flatMap(([, parts]) => parts),
						),
					];
		const share = (starts[at + 1] ?? 1) - start;
		const sized = share === 1 ? made : made.map((each) => withHeightShare(each, share));
		if (before === 0) return sized;
		return sized.map((each) => withColumnsBefore(each, plan.columns.startOf(before)));
	});
}

/** Splits cells into columns and rows of equal size. The cells beside them span the columns and rows that this adds. */
export function splitCells(
	table: TableBlock,
	{ areas, around }: ChosenCells,
	parts: Parts & { readonly widths: readonly number[] },
): SplitTable {
	const plan = planOf(table, areas, parts);
	const grid = gridOf(table);
	const changed = changeRows(table, (row, index) => rowsFor(row, index, grid[index] ?? [], plan));
	const { columns, rows } = plan;
	return {
		table: withColumnWidths(changed, columns.widths),
		area: {
			top: rowsAt(rows, around.top).first,
			bottom: endOf(rowsAt(rows, around.bottom)) - 1,
			left: columns.startOf(around.left),
			right: columns.startOf(around.right + 1) - 1,
		},
	};
}
