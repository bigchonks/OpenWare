import { dashArray } from "../shared/dash-array.ts";
import { ARROW_STROKE, placedArrows } from "./arrow-heads.ts";
import { hexOf, rgbOf } from "./colour-maths.ts";
import type { DrawnLine } from "./line.ts";
import { lineStrands } from "./line-strands.ts";
import { type Matrix, scaledAbout } from "./matrix.ts";
import type { DrawnObject } from "./objects.ts";
import type { OutlinePath } from "./outline-path.ts";
import type { GradientArea } from "./pdf-gradient.ts";
import { presetOutline } from "./preset-outline.ts";
import type { OutlinePart } from "./shape-outline.ts";
import { isPainted, type Paint, type SheetCanvas, type Stroke } from "./sheet-canvas.ts";

/** What an object of a slide has behind it. */
export interface Backdrop {
	/** Where the canvas is for the slide itself. */
	readonly place: Matrix;
	/** Draws the slide's background. */
	draw(): Promise<void>;
}

/** The numbers that PDF gives the ends and corners of lines, by the names of Office Open XML. */
const CAPS: Readonly<Record<string, number>> = { rnd: 1, sq: 2 };
const JOINS: Readonly<Record<string, number>> = { "a:round": 1, "a:bevel": 2 };

/** How a line is drawn, whatever paints it. */
export function strokeOf(line: DrawnLine): Stroke {
	const dashes = dashArray(line);
	return {
		width: line.width,
		dashes: dashes === "none" ? [] : dashes.split(" ").map(Number),
		cap: CAPS[line.cap] ?? 0,
		join: JOINS[line.join] ?? 0,
	};
}

/** A paint as bright beside itself as given, as the shaded side of a cube is. */
function litPaint({ colour, gradient }: Paint, brightness: number): Paint {
	if (brightness === 1) return { colour, gradient };
	const lit = <Colour extends { readonly hex: string }>(from: Colour): Colour => {
		const [red, green, blue] = rgbOf(from.hex);
		return { ...from, hex: hexOf([red * brightness, green * brightness, blue * brightness]) };
	};
	const stops = gradient?.stops.map((stop) => ({ ...stop, colour: lit(stop.colour) }));
	return {
		colour: colour && lit(colour),
		gradient: gradient && { ...gradient, stops: stops ?? [] },
	};
}

/** The part of an object's image that its frame shows, as the frame that all of the image would take. */
function imageFrame({ width, height, crop }: DrawnObject) {
	const wide = width / (1 - crop.left - crop.right);
	const high = height / (1 - crop.top - crop.bottom);
	return { left: -crop.left * wide, top: -crop.top * high, width: wide, height: high };
}

/** Draws the object's image inside of its outline. */
async function drawImage(
	canvas: SheetCanvas,
	object: DrawnObject,
	outline: OutlinePath,
): Promise<void> {
	const path = object.image ?? object.fill.image;
	if (path === null) return;
	await canvas.apart(async () => {
		canvas.clip(outline);
		await canvas.image(path, imageFrame(object));
	});
}

/** Draws an object's line along a part of its outline, with its arrows. */
async function drawLine(
	canvas: SheetCanvas,
	{ path }: OutlinePart,
	line: DrawnLine,
	area: GradientArea,
): Promise<void> {
	for (const strand of lineStrands(path, line)) {
		canvas.stroke(strand.path, line, area, { ...strokeOf(line), width: strand.width });
	}
	for (const { head, matrix } of placedArrows(path, line)) {
		const paint = {
			colour: line.colour ?? line.gradient?.stops[0]?.colour ?? null,
			gradient: null,
		};
		await canvas.apart(() => {
			canvas.transform(matrix);
			if (head.isOpen) canvas.stroke(head.path, paint, area, { width: ARROW_STROKE });
			else canvas.fill(head.path, paint, area);
		});
	}
}

/** Whether the inside of an object's outline shows anything. */
export function isFilledObject({ fill, image }: DrawnObject): boolean {
	return fill.kind === "background" || image !== null || fill.image !== null || isPainted(fill);
}

/** Whether drawing an object's shape shows anything. */
export function hasShape(object: DrawnObject): boolean {
	return isFilledObject(object) || isPainted(object.line);
}

/** What takes an object's outline to how the object is flipped. */
export function flipOf({ flipH, flipV, width, height }: DrawnObject): Matrix {
	return scaledAbout(flipH ? -1 : 1, flipV ? -1 : 1, width / 2, height / 2);
}

/** Draws the slide's background through an object's outline, as if nothing were behind it. */
async function drawBackdrop(
	canvas: SheetCanvas,
	parts: readonly OutlinePart[],
	backdrop: Backdrop,
): Promise<void> {
	await canvas.apart(async () => {
		canvas.clip(parts.filter(({ isFilled }) => isFilled).flatMap(({ path }) => path));
		canvas.goTo(backdrop.place);
		await backdrop.draw();
	});
}

/** Fills an object's outline: with its image over its colour, or each part with the shade it has. */
async function drawInside(
	canvas: SheetCanvas,
	object: DrawnObject,
	parts: readonly OutlinePart[],
	area: GradientArea,
): Promise<void> {
	const { fill } = object;
	const filled = parts.filter(({ isFilled }) => isFilled);
	if (object.image === null && fill.image === null) {
		for (const part of filled) canvas.fill(part.path, litPaint(fill, part.brightness), area);
		return;
	}
	const outline = filled.flatMap(({ path }) => path);
	canvas.fill(outline, fill, area);
	await drawImage(canvas, object, outline);
}

/** Draws an object's shape from its frame's top left: its fill, its image and its outline. */
export async function drawShape(
	canvas: SheetCanvas,
	object: DrawnObject,
	backdrop: Backdrop,
): Promise<void> {
	const { width, height, fill, line } = object;
	const parts = presetOutline({ ...object.geometry, ...object });
	const area = { left: 0, top: 0, width, height, isPage: false };
	await canvas.apart(async () => {
		canvas.transform(flipOf(object));
		if (fill.kind === "background") await drawBackdrop(canvas, parts, backdrop);
		await drawInside(canvas, object, parts, area);
		for (const part of parts.filter(({ isStroked }) => isStroked)) {
			await drawLine(canvas, part, line, area);
		}
	});
}
