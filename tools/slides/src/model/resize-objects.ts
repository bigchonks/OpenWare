import { batch } from "solid-js";
import { changeObjects } from "./change-objects.ts";
import { changeTransforms } from "./change-transforms.ts";
import { moveInside } from "./move-objects.ts";
import { findObject } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { type Place, placeOnSlide } from "./place-on-slide.ts";
import { canTurn } from "./turn-objects.ts";
import { centreOf, type Point } from "./turn-point.ts";
import { emuOf } from "./units.ts";
import {
	booleanAttribute,
	childElements,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

/** The longest side that a resize gives an object, in points, far beyond any slide. */
export const LONGEST_SIDE = 100_000;

/** Where an object lies on the slide once it is resized, and which ways it is flipped doing so. */
export interface ResizedPlace extends Place {
	readonly flipsH: boolean;
	readonly flipsV: boolean;
}

/** A side on the slide as one in groups drawn `scale` times larger. */
function sideInside(length: number, scale: number): number {
	return scale === 0 ? 0 : emuOf(length / Math.abs(scale));
}

function withFlip(transform: XmlElement, flip: "flipH" | "flipV"): XmlElement {
	const isFlipped = booleanAttribute(transform, flip) ?? false;
	return withAttribute(transform, flip, isFlipped ? "0" : "1");
}

/** A transform whose sides are `size` and whose centre is moved, in the units that files hold. */
function withSize(transform: XmlElement, size: Point, move: Point): XmlElement {
	const [offset, extent] = [findChild(transform, "a:off"), findChild(transform, "a:ext")];
	/** Where a side starts that was as long as `before`. */
	const start = (from: number, before: number, now: number) =>
		Math.round(from + (before - now) / 2);
	const across = start(numberAttribute(offset, "x", 0), numberAttribute(extent, "cx", 0), size.x);
	const down = start(numberAttribute(offset, "y", 0), numberAttribute(extent, "cy", 0), size.y);
	const others = childElements(transform).filter((each) => each !== offset && each !== extent);
	return withChildren(transform, [
		element("a:off", { x: across + move.x, y: down + move.y }),
		element("a:ext", { cx: size.x, cy: size.y }),
		...others,
	]);
}

/** Whether a place differs from where an object lies by more than files can tell. */
function isResized(object: DrawnObject, place: ResizedPlace): boolean {
	const before = placeOnSlide(object);
	const sides = ["left", "top", "width", "height"] as const;
	const isMoved = sides.some((side) => emuOf(place[side] - before[side]) !== 0);
	return isMoved || place.flipsH || place.flipsV;
}

function resizedTransform(
	object: DrawnObject,
	place: ResizedPlace,
): (transform: XmlElement) => XmlElement {
	const [from, to] = [centreOf(placeOnSlide(object)), centreOf(place)];
	const move = moveInside(object, { x: to.x - from.x, y: to.y - from.y });
	const size = {
		x: sideInside(place.width, object.groupScale.x),
		y: sideInside(place.height, object.groupScale.y),
	};
	const flips = [
		...(place.flipsH ? (["flipH"] as const) : []),
		...(place.flipsV ? (["flipV"] as const) : []),
	];
	const isFlipped = canTurn(object);
	return (transform) => {
		const resized = withSize(transform, size, move);
		return isFlipped ? flips.reduce(withFlip, resized) : resized;
	};
}

/** Gives each of the objects of the current slide its place, in one change to the presentation. Those that stay as they are keep their elements. */
export function resizeObjects(places: ReadonlyMap<DrawnObject, ResizedPlace>): void {
	const resized = [...places].filter(([object, place]) => isResized(object, place));
	const changes = new Map(
		resized.map(([object, place]) => [object, resizedTransform(object, place)]),
	);
	changeTransforms(
		[...changes.keys()],
		(object) => changes.get(object) ?? ((transform) => transform),
	);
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

/** Gives each of the objects of the current slide its place, as one change. The text of boxes that get another width wraps in it. */
export function resizeAndWrap(places: ReadonlyMap<DrawnObject, ResizedPlace>): void {
	const widened = [...places].filter(([object, { width }]) => emuOf(width) !== emuOf(object.width));
	batch(() => {
		resizeObjects(places);
		wrapText(widened.map(([{ name }]) => name));
	});
}
