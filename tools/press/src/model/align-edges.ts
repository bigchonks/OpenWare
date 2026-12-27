import type { PressMargins } from "@openware/tool-sdk/headless";
import type { LineFrame } from "./paragraph-frame.ts";
import type { Area } from "./pdf-canvas.ts";

/** A line of text on a page, with the frame of its paragraph if that has one. */
interface FramedLine {
	readonly left: number;
	readonly box: { readonly frame?: LineFrame | undefined };
}

/** A cell of a table on a page. */
interface FramedCell {
	readonly left: number;
	readonly frame: { readonly width: number };
}

/** The text of a page, and where its margins are. */
interface FramedPage<Line extends FramedLine, Cell extends FramedCell> {
	readonly body: { readonly lines: readonly Line[]; readonly cells: readonly Cell[] };
	readonly width: number;
	readonly margins: PressMargins;
}

/** Where the margins of a page are, and the middles of the sides of its border. */
interface Edges {
	readonly margins: readonly [left: number, right: number];
	readonly border: readonly [left: number, right: number];
}

/** How far a length may be from another and still count as the same, in points. */
const NEAR = 0.01;

function alignedCell<Cell extends FramedCell>(cell: Cell, { margins, border }: Edges): Cell {
	const end = cell.left + cell.frame.width;
	const left = cell.left <= margins[0] + NEAR ? border[0] : cell.left;
	const right = end >= margins[1] - NEAR ? border[1] : end;
	return { ...cell, left, frame: { ...cell.frame, width: right - left } };
}

function alignedLine<Line extends FramedLine>(line: Line, { margins, border }: Edges): Line {
	const { box, left } = line;
	const { frame } = box;
	if (frame === undefined) return line;
	const reachesLeft = frame.left !== null && left + frame.start <= margins[0] + NEAR;
	const reachesRight = frame.right !== null && left + frame.end >= margins[1] - NEAR;
	const start = reachesLeft ? border[0] - left + (frame.left?.width ?? 0) / 2 : frame.start;
	const end = reachesRight ? border[1] - left - (frame.right?.width ?? 0) / 2 : frame.end;
	return { ...line, box: { ...box, frame: { ...frame, start, end } } };
}

/** The text of a page with the borders of its paragraphs and the edges of its tables that reach the margins moved onto the page's border, which is on the edges of `area`. */
export function alignEdges<Line extends FramedLine, Cell extends FramedCell>(
	{ body, width, margins }: FramedPage<Line, Cell>,
	area: Area,
): { readonly lines: readonly Line[]; readonly cells: readonly Cell[] } {
	const edges: Edges = {
		margins: [margins.left, width - margins.right],
		border: [area.left, area.left + area.width],
	};
	return {
		lines: body.lines.map((line) => alignedLine(line, edges)),
		cells: body.cells.map((cell) => alignedCell(cell, edges)),
	};
}
