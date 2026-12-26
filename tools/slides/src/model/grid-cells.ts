import { spanAround } from "./span-around.ts";
import {
	emptiedCell,
	type GridAxis,
	type GridCell,
	type GridLine,
	type GridRegion,
	type LineRange,
	newLine,
	type TableGrid,
	withLines,
} from "./table-grid.ts";
import { textBody, withTextBody } from "./text-body.ts";
import { charactersOf, withParagraphs } from "./text-edit.ts";
import { childrenNamed, type XmlElement } from "./xml.ts";

/** How many rows and columns a cell is split into. */
export type SplitCounts = Readonly<Record<GridAxis, number>>;

// Regions

/** The smallest block of places that holds some cells, or undefined for none. */
export function regionAround(cells: readonly GridCell[]): GridRegion | undefined {
	if (cells.length === 0) return undefined;
	return {
		rows: spanAround(cells.map(({ rows }) => rows)),
		columns: spanAround(cells.map(({ columns }) => columns)),
	};
}

function meets(one: LineRange, other: LineRange): boolean {
	return one.start < other.start + other.size && other.start < one.start + one.size;
}

/** The cells with a place in a region, from its first row to its last and each row from its first column. */
export function cellsIn({ cells }: TableGrid, { rows, columns }: GridRegion): GridCell[] {
	return cells
		.filter((cell) => meets(cell.rows, rows) && meets(cell.columns, columns))
		.sort(
			(one, other) => one.rows.start - other.rows.start || one.columns.start - other.columns.start,
		);
}

/** The smallest block of whole cells that holds a region. */
export function wholeRegion(grid: TableGrid, region: GridRegion): GridRegion {
	const around = regionAround(cellsIn(grid, region)) ?? region;
	const isWhole =
		around.rows.size === region.rows.size && around.columns.size === region.columns.size;
	return isWhole ? region : wholeRegion(grid, around);
}

// Merging

/** A cell's element holding the paragraphs of each of `sources` that has text. */
function withTextOf(
	cell: XmlElement,
	sources: readonly XmlElement[],
	slideNumber: number,
): XmlElement {
	const paragraphs = sources
		.map(textBody)
		.filter((body) => charactersOf(body, slideNumber) !== "")
		.flatMap((body) => childrenNamed(body, "a:p"));
	return paragraphs.length === 0
		? cell
		: withTextBody(cell, withParagraphs(textBody(cell), paragraphs));
}

/** A grid with the cells of a region, which are whole, as one formatted like the first of them. */
export function mergeCells(grid: TableGrid, region: GridRegion, slideNumber: number): TableGrid {
	const merged = cellsIn(grid, region);
	const [first] = merged;
	if (first === undefined) return grid;
	const sources = merged.map(({ source }) => source);
	const cell = { ...region, source: withTextOf(first.source, sources, slideNumber) };
	const lost = new Set(merged);
	return { ...grid, cells: [cell, ...grid.cells.filter((each) => !lost.has(each))] };
}

// Splitting

/** A whole number shared out in `count` whole parts that differ by 1 at most. */
function sharesOf(total: number, count: number): number[] {
	const upTo = (index: number) => Math.floor((total * index) / count);
	return Array.from({ length: count }, (_, index) => upTo(index + 1) - upTo(index));
}

/** A row or column divided into `count` ones, the first of which goes on as it. */
function dividedLine(axis: GridAxis, line: GridLine, count: number): GridLine[] {
	return sharesOf(line.length, count).map((length, index) =>
		index === 0 ? { ...line, length } : newLine(axis, length),
	);
}

/** A grid whose lines in `range` are divided until there are `count` of them, unless there are as many. The cells beside them span what they are divided into. */
function withRoom(grid: TableGrid, axis: GridAxis, range: LineRange, count: number): TableGrid {
	if (count <= range.size) return grid;
	const shares = sharesOf(count, range.size);
	const divided = grid[axis].map((line, index) =>
		dividedLine(axis, line, shares[index - range.start] ?? 1),
	);
	const starts = [0];
	for (const lines of divided) starts.push((starts.at(-1) ?? 0) + lines.length);
	const moved = ({ start, size }: LineRange): LineRange => {
		const first = starts[start] ?? 0;
		return { start: first, size: (starts[start + size] ?? first) - first };
	};
	const longer = withLines(grid, axis, divided.flat());
	return {
		...longer,
		cells: grid.cells.map((cell) => ({ ...cell, [axis]: moved(cell[axis]) })),
	};
}

/** A range shared out in `count` ranges, or in single lines where it has fewer. */
function partsOf({ start, size }: LineRange, count: number): LineRange[] {
	let next = start;
	return sharesOf(size, Math.min(count, size)).map((share) => {
		const part = { start: next, size: share };
		next += share;
		return part;
	});
}

/** A grid with the cell whose element is `source` split into rows and columns. The rows and columns that it spans are shared out first, and divided only where it takes more. Throws when that makes too many cells. */
export function splitCell(
	grid: TableGrid,
	source: XmlElement,
	counts: SplitCounts,
	slideNumber: number,
): TableGrid {
	const cell = grid.cells.find((each) => each.source === source);
	if (cell === undefined) return grid;
	const wider = withRoom(grid, "columns", cell.columns, counts.columns);
	const roomy = withRoom(wider, "rows", cell.rows, counts.rows);
	return {
		...roomy,
		cells: roomy.cells.flatMap((each) =>
			each.source === source ? piecesOf(each, counts, slideNumber) : [each],
		),
	};
}

/** The cells that one is split into, the first of which keeps its text. */
function piecesOf(cell: GridCell, counts: SplitCounts, slideNumber: number): GridCell[] {
	const columns = partsOf(cell.columns, counts.columns);
	const places = partsOf(cell.rows, counts.rows).flatMap((rows) =>
		columns.map((each) => ({ rows, columns: each })),
	);
	return places.map((place, index) => ({
		...place,
		source: index === 0 ? cell.source : emptiedCell(cell.source, slideNumber),
	}));
}
