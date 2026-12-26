import type { DrawnText } from "./text.ts";
import type { LaidLine } from "./text-layout.ts";

/** Where a line starts and ends down its text, in points. */
type LineExtent = Pick<LaidLine, "top" | "bottom">;

/** How far a line may reach out of its column without going on in the next one, in points. */
const LEEWAY = 0.01;

/** What columns that are as deep as their text have to spare, as a line that lacks the smallest fraction of its room goes on in the next one. */
const SPARE = 1;

/** How often a range of depths is halved to find the one that text needs. */
const HALVINGS = 30;

/** How many columns a text is in. Text whose lines run on is in one. */
export function columnCount({ wraps, columns }: Pick<DrawnText, "wraps" | "columns">): number {
	return wraps ? columns : 1;
}

/** The width of each column of a text whose lines have `length` points of room. */
export function columnWidth(text: DrawnText, length: number): number {
	const count = columnCount(text);
	return Math.max(0, (length - (count - 1) * text.columnSpacing) / count);
}

/** The position of the first line of each column, when columns are `depth` points deep. */
function columnStarts(lines: readonly LineExtent[], depth: number): number[] {
	const starts = [0];
	let top = 0;
	for (const [index, line] of lines.entries()) {
		if (index === 0 || line.bottom - top <= depth + LEEWAY) continue;
		starts.push(index);
		top = line.top;
	}
	return starts;
}

/** Whether lines fit `count` columns that are `depth` points deep. */
export function fitsColumns(lines: readonly LineExtent[], count: number, depth: number): boolean {
	const isLow = lines.every(({ top, bottom }) => bottom - top <= depth + LEEWAY);
	return isLow && columnStarts(lines, depth).length <= count;
}

/** The least depth in points at which lines fit `count` columns, with some to spare. */
export function columnDepth(lines: readonly LineExtent[], count: number): number {
	let low = 0;
	let high = lines.at(-1)?.bottom ?? 0;
	for (let halving = 0; halving < HALVINGS; halving++) {
		const middle = (low + high) / 2;
		if (fitsColumns(lines, count, middle)) high = middle;
		else low = middle;
	}
	return high + SPARE;
}

/** A line moved right and up by some points. */
function movedLine(line: LaidLine, right: number, up: number): LaidLine {
	const { pieces, picture } = line;
	return {
		...line,
		top: line.top - up,
		bottom: line.bottom - up,
		baseline: line.baseline - up,
		pieces: pieces.map((piece) => ({ ...piece, x: piece.x + right })),
		picture: picture && { ...picture, x: picture.x + right },
	};
}

/** Puts lines that are below each other in columns `depth` points deep, each `step` points right of the one before. */
export function flowInColumns(
	lines: readonly LaidLine[],
	{ depth, step }: { readonly depth: number; readonly step: number },
): LaidLine[] {
	const starts = columnStarts(lines, depth);
	let column = 0;
	return lines.map((line, index) => {
		if (index === starts[column + 1]) column++;
		const top = column === 0 ? 0 : (lines[starts[column] ?? 0]?.top ?? 0);
		return movedLine(line, column * step, top);
	});
}
