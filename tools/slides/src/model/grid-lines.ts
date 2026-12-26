import {
	emptiedCell,
	type GridAxis,
	type GridCell,
	type LineRange,
	linesIn,
	newLine,
	type TableGrid,
	withLines,
} from "./table-grid.ts";

/** The axis that the lines of each one run across. */
const ACROSS = { rows: "columns", columns: "rows" } as const;

/** Rows or columns to add before the line `at`: one as long as each of `like`, and formatted like it. */
export interface AddedLines {
	readonly axis: GridAxis;
	readonly at: number;
	readonly like: LineRange;
}

function endOf({ start, size }: LineRange): number {
	return start + size;
}

function holds(range: LineRange, line: number): boolean {
	return range.start <= line && line < endOf(range);
}

/** Whether a range has lines both before and after the edge before the line `at`. */
function isAcross(range: LineRange, at: number): boolean {
	return range.start < at && at < endOf(range);
}

/** Where a range lies once `count` lines are added before the line `at`. One across that edge takes them in. */
function opened(range: LineRange, at: number, count: number): LineRange {
	if (range.start >= at) return { ...range, start: range.start + count };
	return isAcross(range, at) ? { ...range, size: range.size + count } : range;
}

/** The parts of a range that are free: all of it, or single lines where some are taken. */
function freeParts(range: LineRange, taken: ReadonlySet<number>): LineRange[] {
	const lines = linesIn(range);
	const free = lines.filter((line) => !taken.has(line));
	return free.length === lines.length ? [range] : free.map((start) => ({ start, size: 1 }));
}

/** The empty cells of added lines, where no cell of the table reaches over them. Cells merged along the line they are made from are merged in them too. */
function addedCells(
	{ cells }: TableGrid,
	{ axis, at, like }: AddedLines,
	slideNumber: number,
): GridCell[] {
	const across = ACROSS[axis];
	const reaching = cells.filter((cell) => isAcross(cell[axis], at));
	const taken = new Set(reaching.flatMap((cell) => linesIn(cell[across])));
	const cellsLike = (line: number, start: number) =>
		cells
			.filter((cell) => holds(cell[axis], line))
			.flatMap((cell) =>
				freeParts(cell[across], taken).map((part) => ({
					...cell,
					source: emptiedCell(cell.source, slideNumber),
					[axis]: { start, size: 1 },
					[across]: part,
				})),
			);
	return linesIn(like).flatMap((line, index) => cellsLike(line, at + index));
}

/** A grid with rows or columns added. Throws when it then has too many cells. */
export function insertLines(grid: TableGrid, added: AddedLines, slideNumber: number): TableGrid {
	const { axis, at, like } = added;
	const lines = grid[axis]
		.slice(like.start, endOf(like))
		.map(({ length }) => newLine(axis, length));
	const longer = withLines(grid, axis, grid[axis].toSpliced(at, 0, ...lines));
	const moved = grid.cells.map((cell) => ({
		...cell,
		[axis]: opened(cell[axis], at, lines.length),
	}));
	return { ...longer, cells: [...moved, ...addedCells(grid, added, slideNumber)] };
}

/** What is left of a range without the lines `removed`, or undefined when that is nothing. */
function closed(range: LineRange, removed: LineRange): LineRange | undefined {
	const lost = linesIn(range).filter((line) => holds(removed, line)).length;
	const before = Math.min(range.start, endOf(removed)) - removed.start;
	const start = range.start - Math.max(0, before);
	return lost === range.size ? undefined : { start, size: range.size - lost };
}

/** A grid without some of its rows or columns, and without the cells that lie in them alone. */
export function removeLines(grid: TableGrid, axis: GridAxis, removed: LineRange): TableGrid {
	const cells = grid.cells.flatMap((cell) => {
		const range = closed(cell[axis], removed);
		return range === undefined ? [] : [{ ...cell, [axis]: range }];
	});
	return { ...grid, [axis]: grid[axis].toSpliced(removed.start, removed.size), cells };
}
