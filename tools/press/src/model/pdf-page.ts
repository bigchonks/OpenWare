import { cellBox, cellStrokes } from "./cell-drawing.ts";
import { drawWatermark } from "./draw-watermark.ts";
import type { LaidPage, PlacedCell, PlacedLine, PlacedObject } from "./layout.ts";
import { pageBorderStrokes } from "./page-border-strokes.ts";
import { drawStrokes } from "./pdf-borders.ts";
import { turnedRound } from "./pdf-canvas.ts";
import { drawLine } from "./pdf-line.ts";
import { drawObject, isDrawn } from "./pdf-object.ts";
import type { Pen, Surface } from "./pdf-pen.ts";
import type { Turn } from "./turn.ts";

/** The width of the lines that part notes from the text and columns from each other. */
const RULE_WIDTH = 0.75;

function drawCell(canvas: Surface, { frame, left, top, height }: PlacedCell): void {
	const area = { left, top, width: frame.width, height };
	const { hex } = frame.shading ?? { hex: null };
	if (hex !== null) canvas.fillArea(cellBox(frame, area), { hex });
	drawStrokes(canvas, cellStrokes(frame, area));
}

/** Draws something turned on the page as its text is. */
function drawTurned(canvas: Surface, turn: Turn | undefined, draw: () => void): void {
	if (turn === undefined) draw();
	else canvas.within(turnedRound(turn.degrees, turn.x, turn.y), draw);
}

/** Draws a text of a page: the cells of its tables, those around others first, then its lines. */
function drawTexts(
	pen: Pen,
	{ lines, cells }: { lines: readonly PlacedLine[]; cells: readonly PlacedCell[] },
): void {
	pen.mark(undefined, () => {
		for (const cell of cells) drawTurned(pen.canvas, cell.turn, () => drawCell(pen.canvas, cell));
	});
	for (const line of lines) drawTurned(pen.canvas, line.turn, () => drawLine(pen, line));
}

/** Draws the header rows that show again on a page, which are no part of its text. */
function drawRepeats(pen: Pen, { repeats }: LaidPage): void {
	const unmarked: Pen = { ...pen, mark: (_, draw) => pen.mark(undefined, draw) };
	drawTexts(unmarked, repeats);
}

/** Draws the lines that part notes from the text and columns from each other. */
function drawRules(pen: Pen, { rules, columnLines, paper }: LaidPage): void {
	const stroke = { paint: { hex: paper.text }, width: RULE_WIDTH };
	pen.mark(undefined, () => {
		for (const { left, top, width } of rules) {
			pen.canvas.line({ left, top }, { left: left + width, top }, stroke);
		}
		for (const { left, top, height } of columnLines) {
			pen.canvas.line({ left, top }, { left, top: top + height }, stroke);
		}
	});
}

/** Draws the border of a page where it is over what is on that, or where it is behind it. */
function drawPageBorder(pen: Pen, { border }: LaidPage, isInFront: boolean): void {
	if (border === null || border.isInFront !== isInFront) return;
	pen.mark(undefined, () => drawStrokes(pen.canvas, pageBorderStrokes(border)));
}

/** Draws the watermark of a page, which is no part of its text. */
function drawPageWatermark(pen: Pen, { watermark }: LaidPage): void {
	if (watermark !== null) pen.mark(undefined, () => drawWatermark(pen, watermark));
}

/** Draws a page of the document, its corner that of the canvas: its watermark, the objects behind the text, the text, then the other objects. */
export function drawPage(pen: Pen, page: LaidPage): void {
	const { canvas } = pen;
	const { width, height, paper } = page;
	const area = { left: 0, top: 0, width, height };
	const objects = page.objects.filter(({ drawing }) => isDrawn(pen, drawing));
	const drawObjects = (chosen: readonly PlacedObject[]) => {
		for (const each of chosen) {
			drawObject(pen, each, () => {
				for (const text of each.texts) drawTexts(pen, text);
			});
		}
	};
	canvas.clipped(area, () => {
		pen.mark(undefined, () =>
			canvas.fillArea(area, { hex: pen.parts.background ?? paper.background }),
		);
		drawPageBorder(pen, page, false);
		drawPageWatermark(pen, page);
		drawObjects(objects.filter(({ drawing }) => drawing.wrapping === "behind"));
		drawRepeats(pen, page);
		drawTexts(pen, page.body);
		drawRules(pen, page);
		for (const note of page.notes) drawTexts(pen, note);
		drawTexts(pen, page.header);
		drawTexts(pen, page.footer);
		drawObjects(objects.filter(({ drawing }) => drawing.wrapping !== "behind"));
		drawPageBorder(pen, page, true);
	});
}
