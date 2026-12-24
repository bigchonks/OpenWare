import { batch } from "solid-js";
import { givenChoice, optionalFlag, slideCoordinate } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { copyObjects } from "../../model/copy-objects.ts";
import { currentSlide, presentation } from "../../model/document.ts";
import { moveObjects, movingObjects } from "../../model/move-objects.ts";
import { objectsAt } from "../../model/object-at.ts";
import { findObject, selectedObjects, selectObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import { type Place, placeOnSlide } from "../../model/place-on-slide.ts";
import { type ResizedPlace, resizeObjects } from "../../model/resize-objects.ts";
import { onSlide } from "../../model/slide-command.ts";
import { centreOf, type Point, turnPoint } from "../../model/turn-point.ts";
import { emuOf } from "../../model/units.ts";
import { findChild, replaceElement, withAttribute } from "../../model/xml.ts";
import { boundsOf } from "../../shared/bounds-of.ts";
import { evenSize } from "./logic/even-size.ts";
import { type Handle, handleSides, type Sides } from "./logic/handle-sides.ts";
import { sidePlace } from "./logic/side-place.ts";
import { sizeToward } from "./logic/size-toward.ts";
import { snappedMove } from "./logic/snapped-move.ts";

const DIRECTIONS = ["up", "down", "left", "right"] as const;
const HANDLES: readonly Handle[] = [
	"top-left",
	"top",
	"top-right",
	"right",
	"bottom-right",
	"bottom",
	"bottom-left",
	"left",
];

/** How far an arrow key moves an object, or changes its sides, in points: as it is, and with Ctrl held. */
const KEY_STEP = 6;
const FINE_STEP = 1;
/** The longest side a resize gives an object, in points, far beyond any slide. */
const LONGEST_SIDE = 100_000;

const STILL: Point = { x: 0, y: 0 };

type Bounds = ReturnType<typeof boundsOf>;
/** Of an object being resized. A side is below 0 where the resize flips the object. */
type Size = Pick<Place, "width" | "height">;

/** A drag of objects from a point of the slide to another, with the keys held. */
export interface ObjectDrag {
	readonly from: Point;
	readonly to: Point;
	readonly shift: boolean;
	readonly ctrl: boolean;
	readonly alt: boolean;
}

/** A sizing handle dropped at a point of the slide, with the keys held. */
export interface HandleDrop {
	readonly handle: Handle;
	readonly to: Point;
	readonly shift: boolean;
	readonly ctrl: boolean;
}

/** Where the smart guides that a drag snaps to lie: one across the slide's width, one down its height. */
interface Guides {
	readonly x: number | null;
	readonly y: number | null;
}

/** The rectangle around several, of which there is at least one. */
function boundsAround(bounds: readonly Bounds[]): Bounds {
	const left = Math.min(...bounds.map((each) => each.left));
	const top = Math.min(...bounds.map((each) => each.top));
	const right = Math.max(...bounds.map((each) => each.left + each.width));
	const bottom = Math.max(...bounds.map((each) => each.top + each.height));
	return { left, top, width: right - left, height: bottom - top };
}

/** The shown objects that stay as `moving` move: of a group that holds one of these, the others in it. */
function stayingObjects(
	objects: readonly DrawnObject[],
	moving: ReadonlySet<DrawnObject>,
): DrawnObject[] {
	const holdsMoving = ({ children }: DrawnObject): boolean =>
		children.some((child) => moving.has(child) || holdsMoving(child));
	return objects.flatMap((object) => {
		if (object.hidden || moving.has(object)) return [];
		return holdsMoving(object) ? stayingObjects(object.children, moving) : [object];
	});
}

/** What dragged objects line up with: the slide, and the objects that stay where they are. */
function guidingBounds(moving: readonly DrawnObject[]): Bounds[] {
	const { width, height } = presentation()?.size ?? { width: 0, height: 0 };
	const staying = stayingObjects(currentSlide()?.objects ?? [], new Set(moving));
	const bounds = staying.map((object) => boundsOf(placeOnSlide(object)));
	return [{ left: 0, top: 0, width, height }, ...bounds];
}

/** How far a drag goes, held to the axis of its larger move with Shift. */
function dragLength({ from, to, shift }: ObjectDrag): Point {
	const [x, y] = [to.x - from.x, to.y - from.y];
	if (!shift) return { x, y };
	return Math.abs(x) >= Math.abs(y) ? { x, y: 0 } : { x: 0, y };
}

/** How far a drag moves the selected objects, and the smart guides it snaps them to. */
function snappedDrag(drag: ObjectDrag): { move: Point; guides: Guides } {
	const move = dragLength(drag);
	const objects = movingObjects();
	const isStill = move.x === 0 && move.y === 0;
	if (drag.alt || isStill || objects.length === 0) return { move, guides: { x: null, y: null } };
	const dragged = boundsAround(objects.map((object) => boundsOf(placeOnSlide(object))));
	const others = guidingBounds(drag.ctrl ? [] : objects);
	const across = snappedMove(
		move.x,
		{ start: dragged.left, size: dragged.width },
		others.map(({ left, width }) => ({ start: left, size: width })),
	);
	const down = snappedMove(
		move.y,
		{ start: dragged.top, size: dragged.height },
		others.map(({ top, height }) => ({ start: top, size: height })),
	);
	// With Shift held, the objects keep to their line across or down the slide.
	const [holdsAcross, holdsDown] = [drag.shift && move.x === 0, drag.shift && move.y === 0];
	return {
		move: { x: holdsAcross ? 0 : across.move, y: holdsDown ? 0 : down.move },
		guides: { x: holdsAcross ? null : across.guide, y: holdsDown ? null : down.guide },
	};
}

/** Where the selected objects, or with Ctrl their copies, would lie at the end of a drag, and its smart guides. */
export function draggedPlaces(drag: ObjectDrag): { places: Place[]; guides: Guides } {
	const { move, guides } = snappedDrag(drag);
	const places = movingObjects().map((object) => {
		const place = placeOnSlide(object);
		return { ...place, left: place.left + move.x, top: place.top + move.y };
	});
	return { places, guides };
}

/** Selects the object a drag starts on alone, or the group around it, unless that or something in it there is selected. Gives whether the drag starts on one. */
function takeHold(point: Point): boolean {
	const under = objectsAt(point);
	const [outermost, selected] = [under.at(-1), new Set(selectedObjects())];
	if (outermost === undefined) return false;
	if (!under.some((object) => selected.has(object))) selectObjects([outermost.name]);
	return true;
}

/** The point nearest to a press on the object named where object.drag takes hold of it: the press itself, or the object's centre for one outside of its frame, as on text that is too long for it. */
export function graspPoint(name: string, point: Point): Point {
	const object = findObject(name);
	if (object === undefined || objectsAt(point).includes(object)) return point;
	return centreOf(placeOnSlide(object));
}

function dragObjects(args: Arguments): void {
	const drag = {
		from: { x: slideCoordinate(args, "x"), y: slideCoordinate(args, "y") },
		to: { x: slideCoordinate(args, "toX"), y: slideCoordinate(args, "toY") },
		shift: optionalFlag(args, "shift") ?? false,
		ctrl: optionalFlag(args, "ctrl") ?? false,
		alt: optionalFlag(args, "alt") ?? false,
	};
	if (!takeHold(drag.from)) return;
	const { move } = snappedDrag(drag);
	if (move.x === 0 && move.y === 0) return;
	batch(() => {
		if (drag.ctrl) copyObjects(movingObjects());
		moveObjects(movingObjects(), () => move);
	});
}

/** How far an arrow key's direction goes, with its `fine` step or the usual one. */
function keyStep(args: Arguments): Point {
	const direction = givenChoice(args, "direction", DIRECTIONS);
	const step = optionalFlag(args, "fine") ? FINE_STEP : KEY_STEP;
	const steps: Readonly<Record<typeof direction, Point>> = {
		up: { x: 0, y: -step },
		down: { x: 0, y: step },
		left: { x: -step, y: 0 },
		right: { x: step, y: 0 },
	};
	return steps[direction];
}

/** The parts of the two axes that a frame takes up. */
function spansOf({ left, top, width, height }: Place) {
	return { across: { start: left, size: width }, down: { start: top, size: height } };
}

/** The size that an object at `place` takes with its handle dropped, not yet in proportion for Shift. */
function sizeAt(place: Place, { handle, to, ctrl }: HandleDrop): Size {
	const sides = handleSides(handle);
	const { across, down } = spansOf(place);
	// An object's sides run across and down before it is turned, so the point is seen from there.
	const seen = turnPoint(to, centreOf(place), -place.rotation);
	return {
		width: sizeToward(across, sides.across, seen.x, ctrl),
		height: sizeToward(down, sides.down, seen.y, ctrl),
	};
}

function limited(side: number): number {
	return Math.max(-LONGEST_SIDE, Math.min(LONGEST_SIDE, side));
}

/** Where an object lies once it is resized by the sides of its frame that `sides` tells. The other sides stay, or its centre with `fromCentre`. */
function resizedPlace(place: Place, sides: Sides, size: Size, fromCentre: boolean): ResizedPlace {
	const [width, height] = [limited(size.width), limited(size.height)];
	const share = fromCentre ? 0 : 0.5;
	const shift = {
		x: sides.across * (width - place.width) * share,
		y: sides.down * (height - place.height) * share,
	};
	const turned = turnPoint(shift, STILL, place.rotation);
	const centre = centreOf(place);
	return {
		left: centre.x + turned.x - Math.abs(width) / 2,
		top: centre.y + turned.y - Math.abs(height) / 2,
		width: Math.abs(width),
		height: Math.abs(height),
		rotation: place.rotation,
		flipsH: width < 0,
		flipsV: height < 0,
	};
}

/** A side as long beside `before` as a side of another object is beside its own. */
function inProportion(before: number, other: { size: number; before: number }): number {
	return other.before === 0 ? before : (before * other.size) / other.before;
}

/** A size that changes as another object's does. */
function sizeLike(place: Place, size: Size, before: Size): Size {
	return {
		width: inProportion(place.width, { size: size.width, before: before.width }),
		height: inProportion(place.height, { size: size.height, before: before.height }),
	};
}

/** The size of the backmost selected object with its handle dropped. */
function droppedSize(place: Place, drop: HandleDrop): Size {
	const size = sizeAt(place, drop);
	const { across, down } = handleSides(drop.handle);
	const isCorner = across !== 0 && down !== 0;
	return drop.shift && isCorner ? evenSize(size, place) : size;
}

/** Where the selected objects would lie with the backmost one's handle dropped, the others changed in the same proportion. */
export function resizedPlaces(drop: HandleDrop): Map<DrawnObject, ResizedPlace> {
	const objects = movingObjects();
	const [first] = objects;
	if (first === undefined) return new Map();
	const before = placeOnSlide(first);
	const [size, sides] = [droppedSize(before, drop), handleSides(drop.handle)];
	return new Map(
		objects.map((object) => {
			const place = placeOnSlide(object);
			const own = object === first ? size : sizeLike(place, size, before);
			return [object, resizedPlace(place, sides, own, drop.ctrl)];
		}),
	);
}

/** Where a handle of an object lies on the slide once the object's sides are `size`. */
function handleAt(place: Place, { handle, ctrl }: HandleDrop, size: Size): Point {
	const sides = handleSides(handle);
	const { across, down } = spansOf(place);
	const point = {
		x: sidePlace(across, sides.across, size.width, ctrl),
		y: sidePlace(down, sides.down, size.height, ctrl),
	};
	return turnPoint(point, centreOf(place), place.rotation);
}

/** Where a handle of the object named `name` lies on the slide. */
export function handlePoint(name: string, handle: Handle): Point {
	const object = findObject(name);
	if (object === undefined) return STILL;
	const place = placeOnSlide(object);
	return handleAt(place, { handle, to: STILL, shift: false, ctrl: false }, place);
}

/**
 * Where the backmost selected object's handle would be dropped to resize the objects as dropping the
 * handle of the one named `name` does: object.resize takes the first, and a person can drag any of them.
 */
export function backmostDrop(name: string, drop: HandleDrop): HandleDrop {
	const objects = movingObjects();
	const [first, dragged] = [objects[0], objects.find((object) => object.name === name)];
	if (first === undefined || dragged === undefined || first === dragged) return drop;
	const [from, to] = [placeOnSlide(dragged), placeOnSlide(first)];
	return { ...drop, to: handleAt(to, drop, sizeLike(to, sizeAt(from, drop), from)) };
}

/** Has the lines of the text boxes named wrap from now on. One that was as wide as its text keeps the width it is given so. */
function wrapText(names: readonly string[]): void {
	const boxes = names.flatMap((name) => {
		const object = findObject(name);
		const body = findChild(object?.source, "p:txBody/a:bodyPr");
		return object?.kind === "text-box" && body?.attributes.wrap === "none"
			? [{ object, body }]
			: [];
	});
	changeObjects(boxes, (source, { body }) =>
		replaceElement(source, body, withAttribute(body, "wrap", "square")),
	);
}

/** Resizes objects to the places given, as one change. */
function resizeTo(places: ReadonlyMap<DrawnObject, ResizedPlace>): void {
	const widened = [...places].filter(([object, { width }]) => emuOf(width) !== emuOf(object.width));
	batch(() => {
		resizeObjects(places);
		wrapText(widened.map(([{ name }]) => name));
	});
}

function resizeByKey(args: Arguments): void {
	const step = keyStep(args);
	const places = movingObjects().map((object) => {
		const place = placeOnSlide(object);
		// Up makes an object taller, and down shorter.
		const size = {
			width: Math.max(0, place.width + step.x),
			height: Math.max(0, place.height - step.y),
		};
		return [object, resizedPlace(place, handleSides("bottom-right"), size, false)] as const;
	});
	resizeTo(new Map(places));
}

/** A command that acts on the selected objects that move, and so is disabled while there are none. */
function onMoving(run: Command["run"]): Command {
	return { run, disabled: () => movingObjects().length === 0 };
}

export const commands: Commands = {
	"object.drag": onSlide(dragObjects),
	"object.nudge": onMoving((args) => {
		const step = keyStep(args);
		moveObjects(movingObjects(), () => step);
	}),
	"object.resize": onMoving((args) => {
		const drop = {
			handle: givenChoice(args, "handle", HANDLES),
			to: { x: slideCoordinate(args, "toX"), y: slideCoordinate(args, "toY") },
			shift: optionalFlag(args, "shift") ?? false,
			ctrl: optionalFlag(args, "ctrl") ?? false,
		};
		resizeTo(resizedPlaces(drop));
	}),
	"object.resize-key": onMoving(resizeByKey),
};
