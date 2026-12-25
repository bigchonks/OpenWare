import type { LaidPage, PlacedCell, PlacedLine, PlacedObject } from "./layout.ts";
import { drawBorders } from "./pdf-borders.ts";
import type { Canvas } from "./pdf-canvas.ts";
import { drawLine } from "./pdf-line.ts";
import { drawObject } from "./pdf-object.ts";
import type { Pen } from "./pdf-pen.ts";

/** The width of the line that parts notes from the text. */
const RULE_WIDTH = 0.75;

function drawCell(canvas: Canvas, { frame, left, top, height }: PlacedCell): void {
	const area = { left, top, width: frame.width, height };
	if (frame.fill !== null) canvas.fillArea(area, { hex: frame.fill });
	drawBorders(canvas, area, frame.borders);
}

/** Draws a text of a page: the cells of its tables, those around others first, then its lines. */
function drawTexts(
	pen: Pen,
	{ lines, cells }: { lines: readonly PlacedLine[]; cells: readonly PlacedCell[] },
): void {
	pen.tags.mark(pen.canvas, undefined, () => {
		for (const cell of cells) drawCell(pen.canvas, cell);
	});
	for (const line of lines) drawLine(pen, line);
}

function drawRules({ canvas, tags }: Pen, { rules, paper }: LaidPage): void {
	tags.mark(canvas, undefined, () => {
		for (const { left, top, width } of rules) {
			const paint = { hex: paper.text };
			canvas.line({ left, top }, { left: left + width, top }, { paint, width: RULE_WIDTH });
		}
	});
}

/** Draws a page of the document, its corner that of the canvas: the objects behind the text, the text, then the other objects. */
export function drawPage(pen: Pen, page: LaidPage): void {
	const { canvas, tags } = pen;
	const { width, height, paper } = page;
	const area = { left: 0, top: 0, width, height };
	const drawObjects = (objects: readonly PlacedObject[]) => {
		for (const each of objects) drawObject(pen, each, () => drawTexts(pen, each));
	};
	canvas.clipped(area, () => {
		tags.mark(canvas, undefined, () => canvas.fillArea(area, { hex: paper.background }));
		drawObjects(page.objects.filter(({ drawing }) => drawing.wrapping === "behind"));
		drawTexts(pen, page.body);
		drawRules(pen, page);
		for (const note of page.notes) drawTexts(pen, note);
		drawTexts(pen, page.header);
		drawTexts(pen, page.footer);
		drawObjects(page.objects.filter(({ drawing }) => drawing.wrapping !== "behind"));
	});
}
