import { addObject } from "../../model/add-object.ts";
import { optionalFlag, optionalText, slideCoordinate } from "../../model/arguments.ts";
import { chooseShape, chosenShape, forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import { lineElement, shapeElement, textBoxElement } from "../../model/drawn-shape.ts";
import { type GluedLine, gluedLine } from "../../model/glued-line.ts";
import { nearestSite } from "../../model/nearest-site.ts";
import { type NewKind, newObjectFormat } from "../../model/new-object-format.ts";
import type { DrawnFrame } from "../../model/object-frame.ts";
import {
	type GalleryShape,
	galleryName,
	galleryShape,
	isPath,
	type ShapeId,
	shapeNamed,
	shapeObjectName,
} from "../../model/shape-gallery.ts";
import { snappedPoint } from "../../model/slide-aids.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { Point } from "../../model/turn-point.ts";
import { t } from "../../text.ts";
import { drawnFrame } from "./logic/drawn-frame.ts";

/** The side of the shape that a click draws, and the length of the line. */
const CLICK_SIZE = 72;

const STRAIGHT: ReadonlySet<string> = new Set(["line", "straightConnector1"]);

function isLine({ arrows }: GalleryShape): boolean {
	return arrows !== undefined;
}

/** The shape that the `shape` argument names, or undefined when it is left out. Throws when the gallery does not hold it. */
function givenShape(args: Arguments): ShapeId | undefined {
	const name = optionalText(args, "shape");
	if (name === undefined) return undefined;
	const id = shapeNamed(name);
	if (id === undefined) throw new Error(t("problem.no-shape", { name }));
	return id;
}

/** Where a drag that draws a shape starts or ends for a pointer at a point: on the grid while objects snap to it, unless Alt keeps it free or an end of a line is near what it is glued to. */
export function drawnPoint(id: ShapeId, point: Point, isFree: boolean): Point {
	const isGlued = isLine(galleryShape(id)) && nearestSite(point) !== undefined;
	return snappedPoint(point, isFree || isGlued);
}

/** Where a drag from a point ended, given how it lands on the slide, or undefined for a click. */
function dragEnd(
	args: Arguments,
	from: Point,
	landing: (point: Point) => Point,
): Point | undefined {
	if (args.toX === undefined && args.toY === undefined) return undefined;
	const to = landing({ x: slideCoordinate(args, "toX"), y: slideCoordinate(args, "toY") });
	return to.x === from.x && to.y === from.y ? undefined : to;
}

/** Where the drag that a click stands for ends. */
function clickEnd({ x, y }: Point, { preset }: GalleryShape): Point {
	return { x: x + CLICK_SIZE, y: STRAIGHT.has(preset) ? y : y + CLICK_SIZE };
}

/** The frame that a drag draws a shape in, with Shift and Ctrl as they are held. */
export function draggedFrame(
	id: ShapeId,
	from: Point,
	to: Point,
	held: { shift: boolean; ctrl: boolean },
): DrawnFrame {
	return drawnFrame({
		from,
		to,
		isLine: isLine(galleryShape(id)),
		keepsShape: held.shift,
		fromCentre: held.ctrl,
	});
}

/** The line that a drag draws, or undefined for a shape that is none. */
export function draggedLine(id: ShapeId, frame: DrawnFrame): GluedLine | undefined {
	const shape = galleryShape(id);
	return isLine(shape) ? gluedLine(shape.preset, frame) : undefined;
}

/** What a shape is to the defaults for new objects. */
function kindOf({ isTextBox, isOpen, arrows }: GalleryShape): NewKind {
	if (isTextBox) return "text-box";
	if (arrows !== undefined) return "line";
	return isOpen ? "open-shape" : "shape";
}

/** Puts a shape in a frame on the current slide. A line is glued to what its ends are near. A text box drawn by a drag wraps its text, and one drawn by a click grows with it. Each is formatted as the default for its kind. */
function insertShape(id: ShapeId, frame: DrawnFrame, isDragged: boolean): string | undefined {
	const shape = galleryShape(id);
	const { isTextBox = false } = shape;
	const line = draggedLine(id, frame);
	const { pack, format } = newObjectFormat(kindOf(shape));
	return addObject(
		shapeObjectName(id),
		(identity) => {
			const drawn = { identity, shape, frame };
			if (isTextBox) return format(textBoxElement(drawn, isDragged));
			return format(line === undefined ? shapeElement(drawn) : lineElement({ ...drawn, line }));
		},
		isTextBox,
		pack,
	);
}

function drawShape(args: Arguments): string | undefined {
	const id = givenShape(args) ?? chosenShape();
	if (id === null) throw new Error(t("problem.choose-shape"));
	if (isPath(id)) throw new Error(t("problem.shape-by-points", { name: galleryName(id) }));
	const isFree = optionalFlag(args, "alt") ?? false;
	const landing = (point: Point) => drawnPoint(id, point, isFree);
	const from = landing({ x: slideCoordinate(args, "x"), y: slideCoordinate(args, "y") });
	const to = dragEnd(args, from, landing);
	const shift = optionalFlag(args, "shift") ?? false;
	const ctrl = optionalFlag(args, "ctrl") ?? false;
	const frame =
		to === undefined
			? draggedFrame(id, from, clickEnd(from, galleryShape(id)), { shift: false, ctrl: false })
			: draggedFrame(id, from, to, { shift, ctrl });
	forgetChosenShape();
	return insertShape(id, frame, to !== undefined);
}

/** The arguments of shape.draw with the shape it draws, as the choice of it ends then. */
function withChosenShape(args: Arguments): Arguments {
	const id = chosenShape();
	return id === null || isPath(id) ? args : { shape: galleryName(id), ...args };
}

export const commands: Commands = {
	"shape.choose": onSlide((args) => {
		const id = givenShape(args);
		if (id === undefined) throw new Error(t("problem.text", { name: "shape" }));
		chooseShape(id);
	}),
	"shape.draw": { ...onSlide(drawShape), repeats: withChosenShape },
};
