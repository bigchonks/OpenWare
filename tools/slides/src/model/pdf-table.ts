import type { DrawnLine } from "./line.ts";
import { moved } from "./matrix.ts";
import { type PathPoint, Pen } from "./outline-path.ts";
import { drawFill } from "./pdf-fill.ts";
import { strokeOf } from "./pdf-shape.ts";
import { drawText, heightForText } from "./pdf-text.ts";
import { rectanglePath, type SheetCanvas } from "./sheet-canvas.ts";
import type { DrawnCell, DrawnTable } from "./table.ts";
import { shownCells } from "./table-cells.ts";

/** Where a cell is drawn in its table, in points. */
interface CellFrame {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

/** A cell with where it is drawn. */
interface PlacedCell {
	readonly cell: DrawnCell;
	readonly frame: CellFrame;
}

function sum(lengths: readonly number[]): number {
	return lengths.reduce((total, length) => total + length, 0);
}

/** The heights of a table's rows: as the file gives them, or as high as their text where that takes more. */
async function rowHeights(table: DrawnTable): Promise<number[]> {
	const heights = [...table.rows];
	for (const { row, rowSpan, text, width } of shownCells(table)) {
		if (rowSpan > 1) continue;
		heights[row - 1] = Math.max(heights[row - 1] ?? 0, await heightForText(text, width));
	}
	return heights;
}

function frameOf(
	{ row, column, rowSpan, columnSpan }: DrawnCell,
	columns: readonly number[],
	rows: readonly number[],
): CellFrame {
	return {
		left: sum(columns.slice(0, column - 1)),
		top: sum(rows.slice(0, row - 1)),
		width: sum(columns.slice(column - 1, column - 1 + columnSpan)),
		height: sum(rows.slice(row - 1, row - 1 + rowSpan)),
	};
}

function drawBorders(
	canvas: SheetCanvas,
	{ borders, diagonals }: DrawnCell,
	frame: CellFrame,
): void {
	const { left, top, width, height } = frame;
	const [right, bottom] = [left + width, top + height];
	const edges: readonly (readonly [DrawnLine, PathPoint, PathPoint])[] = [
		[borders.top, [left, top], [right, top]],
		[borders.right, [right, top], [right, bottom]],
		[borders.bottom, [left, bottom], [right, bottom]],
		[borders.left, [left, top], [left, bottom]],
		[diagonals.down, [left, top], [right, bottom]],
		[diagonals.up, [left, bottom], [right, top]],
	];
	for (const [line, start, end] of edges) {
		const path = new Pen()
			.move(...start)
			.line(end)
			.path();
		canvas.stroke(path, line, { ...frame, isPage: false }, strokeOf(line));
	}
}

async function drawCellText(
	canvas: SheetCanvas,
	{ text }: DrawnCell,
	{ left, top, width, height }: CellFrame,
): Promise<void> {
	await canvas.apart(async () => {
		canvas.transform(moved(left, top));
		await drawText(canvas, text, { width, height, isUpsideDown: false, role: "P" });
	});
}

/** Draws the text of a row's cells, which are headers in the first row of a table that has one. */
async function drawRowText(
	canvas: SheetCanvas,
	cells: readonly PlacedCell[],
	hasHeaderRow: boolean,
): Promise<void> {
	await canvas.group({ role: "TR" }, async () => {
		for (const { cell, frame } of cells) {
			const role = hasHeaderRow && cell.row === 1 ? "TH" : "TD";
			await canvas.group({ role }, () => drawCellText(canvas, cell, frame));
		}
	});
}

/** Draws a table from its top left: what is behind its cells, their fills, their borders over them, and then their text, row by row. */
export async function drawTable(canvas: SheetCanvas, table: DrawnTable): Promise<void> {
	const rows = await rowHeights(table);
	const cells = shownCells(table).map((cell) => ({
		cell,
		frame: frameOf(cell, table.columns, rows),
	}));
	await canvas.decoration(async () => {
		const size = { width: sum(table.columns), height: sum(rows) };
		const whole = rectanglePath(0, 0, size.width, size.height);
		await drawFill(canvas, whole, table.background, { left: 0, top: 0, ...size, isPage: false });
		for (const { cell, frame } of cells) {
			const { left, top, width, height } = frame;
			const outline = rectanglePath(left, top, width, height);
			await drawFill(canvas, outline, cell.fill, { ...frame, isPage: false });
		}
		for (const { cell, frame } of cells) drawBorders(canvas, cell, frame);
	});
	await canvas.group({ role: "Table" }, async () => {
		for (const row of Map.groupBy(cells, ({ cell }) => cell.row).values()) {
			await drawRowText(canvas, row, table.options.headerRow);
		}
	});
}
