import { dashLengths } from "./dash-lengths.ts";
import { type Drawing, isPlaceOnly, shownImages } from "./drawing.ts";
import { drawnInside } from "./drawn-inside.ts";
import type { DrawnLine } from "./fill.ts";
import { faceFor } from "./fonts.ts";
import type { PlacedObject } from "./layout.ts";
import {
	type Area,
	type Corner,
	type LineLook,
	type Matrix,
	movedBy,
	type Paint,
	turnedRound,
} from "./pdf-canvas.ts";
import type { Pen } from "./pdf-pen.ts";
import { textWidth } from "./pdf-text.ts";
import { pictureBox } from "./picture-crop.ts";
import { pictureOutline } from "./picture-outline.ts";
import { type PartPaint, type ShapePart, shapeParts } from "./shape-parts.ts";

/** The look of the place of an object that is not drawn. */
const PLACE_LINE: LineLook = { paint: { hex: "#000000" }, width: 0.75, dashes: [2.25, 2.25] };
const PLACE_SIZE = 9;

function paintOf({ gradient, colour }: PartPaint, area: Area): Paint | undefined {
	if (gradient !== null && gradient.stops.length > 0) return { gradient, area };
	return colour ?? undefined;
}

function outlineOf(line: DrawnLine, area: Area): LineLook | undefined {
	const paint = paintOf(line, area);
	if (paint === undefined || line.width <= 0) return undefined;
	return { paint, width: line.width, dashes: dashLengths(line.dash, line.width) };
}

/** Draws the place of an object, with its name in the middle. */
function drawPlace(pen: Pen, { name }: Drawing, area: Area): void {
	const { canvas } = pen;
	const { width, height } = area;
	const face = faceFor({ font: "Inter", bold: false, italic: false });
	canvas.path(`M0 0L${width} 0L${width} ${height}L0 ${height}Z`, undefined, PLACE_LINE);
	const left = (width - textWidth(name, face, PLACE_SIZE)) / 2;
	const baseline = height / 2 + PLACE_SIZE / 3;
	const look = { face, size: PLACE_SIZE, colour: "#000000" };
	canvas.clipped(area, () => pen.write({ text: name, ...look, left, baseline }));
}

/** Draws a part of a shape, with the arrows at its ends. */
function drawPart({ canvas }: Pen, part: ShapePart, line: DrawnLine, area: Area): void {
	const outline = outlineOf({ ...line, ...part.line }, area);
	canvas.path(part.path, paintOf(part.fill, area), outline);
	if (outline === undefined) return;
	const { paint, width } = outline;
	for (const { path, isFilled } of part.heads) {
		if (isFilled) canvas.path(path, paint, undefined);
		else canvas.path(path, undefined, { paint, width });
	}
}

/** Draws an object's picture, cut to the object's outline. One in several parts has the picture drawn in each. */
function drawCut({ canvas }: Pen, drawing: Drawing, drawImage: (area: Area) => void): void {
	const area = pictureBox(drawing);
	const outline = pictureOutline(drawing);
	if (outline.length === 0) drawImage(area);
	for (const path of outline) canvas.withinPath(path, () => drawImage(area));
}

/** Draws an object without its text: its picture, then its shape, filled and outlined. */
function drawShape(pen: Pen, drawing: Drawing): void {
	const { canvas } = pen;
	const { width, height, flipH, flipV } = drawing;
	const area = { left: 0, top: 0, width, height };
	const paths = shownImages(drawing);
	const [drawImage] = paths.flatMap((path) => pen.pictureAt(path, drawing.look) ?? []);
	if (isPlaceOnly(drawing) || (paths.length > 0 && drawImage === undefined)) {
		drawPlace(pen, drawing, area);
		return;
	}
	const flipped: Matrix = [
		...([flipH ? -1 : 1, 0, 0, flipV ? -1 : 1] as const),
		...([flipH ? width : 0, flipV ? height : 0] as const),
	];
	canvas.within(flipped, () => {
		if (drawImage !== undefined) {
			const opacity = 1 - drawing.look.transparency / 100;
			canvas.faded(opacity, () => drawCut(pen, drawing, drawImage));
		}
		for (const part of shapeParts(drawing)) drawPart(pen, part, drawing.line, area);
	});
}

/** Draws an object and those inside it, its corner at a place in the one around it. */
function drawDrawing(pen: Pen, drawing: Drawing, corner: Corner): void {
	if (drawing.hidden) return;
	const { width, height, rotation } = drawing;
	const children = drawnInside(drawing);
	pen.canvas.within(movedBy(corner.left, corner.top), () => {
		pen.canvas.within(turnedRound(rotation, width / 2, height / 2), () => {
			if (children.length === 0) drawShape(pen, drawing);
			for (const child of children) {
				const { left, top } = child;
				drawDrawing(pen, child, { left: left - drawing.left, top: top - drawing.top });
			}
		});
	});
}

/** The matrix that turns what is drawn on the page as an object is turned. */
function turnedAs({ drawing, left, top }: PlacedObject): Matrix {
	const { width, height, rotation } = drawing;
	return turnedRound(rotation, left + width / 2, top + height / 2);
}

/** Whether an object is drawn: where drawings are left out, only a picture in line with the text is. */
export function isDrawn({ parts }: Pen, { kind, wrapping }: Drawing): boolean {
	return parts.drawings || (kind === "picture" && wrapping === "in-line");
}

/** Draws an object in its place on the page, then what `drawTexts` draws of its texts, which have turns of their own. */
export function drawObject(pen: Pen, placed: PlacedObject, drawTexts: () => void): void {
	const { canvas, structure } = pen;
	const { drawing, anchored, left, top } = placed;
	if (drawing.hidden) return;
	const tag = structure.ofObject(anchored);
	pen.mark(tag, () => drawDrawing(pen, drawing, { left, top }));
	drawTexts();
	const { width, height, link } = drawing;
	if (link === null) return;
	canvas.within(turnedAs(placed), () => pen.link({ left, top, width, height }, link, tag));
}
