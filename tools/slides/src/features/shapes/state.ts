import { addObject } from "../../model/add-object.ts";
import { finiteNumber, optionalFlag, optionalText } from "../../model/arguments.ts";
import { chooseShape, chosenShape, forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Commands } from "../../model/command.ts";
import {
	type DrawnFrame,
	lineElement,
	shapeElement,
	textBoxElement,
} from "../../model/drawn-shape.ts";
import {
	type GalleryShape,
	galleryName,
	galleryShape,
	type ShapeId,
	shapeNamed,
} from "../../model/shape-gallery.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { Point } from "../../model/turn-point.ts";
import { t } from "../../text.ts";
import { drawnFrame } from "./logic/drawn-frame.ts";

/** The side of the shape that a click draws, and the length of the line. */
const CLICK_SIZE = 72;
/** The longest side a slide can have. Shapes may lie as far as that outside of it. */
const LONGEST_SIDE = 4032;

/** What the names of some shapes on a slide start with, where that is not the gallery's name. */
const OBJECT_NAMES: Partial<Record<ShapeId, string>> = {
	"text-box": "TextBox",
	line: "Straight Connector",
	"line-arrow": "Straight Arrow Connector",
	"line-arrow-double": "Straight Arrow Connector",
};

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

function coordinate(args: Arguments, name: string): number {
	const value = finiteNumber(args, name);
	const [least, most] = [-LONGEST_SIDE, 2 * LONGEST_SIDE];
	if (value >= least && value <= most) return value;
	throw new Error(t("problem.range-points", { name, least, most }));
}

/** Where a drag ended, or undefined for a click. */
function dragEnd(args: Arguments, from: Point): Point | undefined {
	if (args.toX === undefined && args.toY === undefined) return undefined;
	const to = { x: coordinate(args, "toX"), y: coordinate(args, "toY") };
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

/** Puts a shape in a frame on the current slide. A text box drawn by a drag wraps its text, and one drawn by a click grows with it. */
function insertShape(id: ShapeId, frame: DrawnFrame, isDragged: boolean): string | undefined {
	const shape = galleryShape(id);
	const { isTextBox = false } = shape;
	return addObject(
		OBJECT_NAMES[id] ?? galleryName(id),
		(identity) => {
			const drawn = { identity, shape, frame };
			if (isTextBox) return textBoxElement(drawn, isDragged);
			return isLine(shape) ? lineElement(drawn) : shapeElement(drawn);
		},
		isTextBox,
	);
}

function drawShape(args: Arguments): string | undefined {
	const id = givenShape(args) ?? chosenShape();
	if (id === null) throw new Error(t("problem.choose-shape"));
	const from = { x: coordinate(args, "x"), y: coordinate(args, "y") };
	const to = dragEnd(args, from);
	const shift = optionalFlag(args, "shift") ?? false;
	const ctrl = optionalFlag(args, "ctrl") ?? false;
	const frame =
		to === undefined
			? draggedFrame(id, from, clickEnd(from, galleryShape(id)), { shift: false, ctrl: false })
			: draggedFrame(id, from, to, { shift, ctrl });
	forgetChosenShape();
	return insertShape(id, frame, to !== undefined);
}

export const commands: Commands = {
	"shape.choose": onSlide((args) => {
		const id = givenShape(args);
		if (id === undefined) throw new Error(t("problem.text", { name: "shape" }));
		chooseShape(id);
	}),
	"shape.draw": onSlide(drawShape),
};
