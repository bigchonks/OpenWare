import { batch, createSignal } from "solid-js";
import { givenChoice, numberFrom, optionalFlag, slideCoordinate } from "../../model/arguments.ts";
import { boundsAround } from "../../model/bounds-around.ts";
import { changeInFrame } from "../../model/change-in-frame.ts";
import { changeObjects } from "../../model/change-objects.ts";
import {
	nearestPlace,
	type OutlinePlace,
	POINT_HANDLES,
	POINT_TYPES,
	type PointHandle,
	pointsBeside,
	withAddedPoint,
	withMovedHandle,
	withMovedPoint,
	withoutPoint,
	withPointType,
} from "../../model/change-points.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { onlyShape, pointedShape, shapePoints } from "../../model/edited-points.ts";
import { partsGeometry, pathFrame } from "../../model/freeform.ts";
import type { Frame } from "../../model/object-frame.ts";
import { editedText, selectedObjects, selectObjects } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import {
	everyPoint,
	outlineThrough,
	type PointPart,
	segmentPoints,
	segmentsOf,
} from "../../model/outline-points.ts";
import { pointAlong } from "../../model/path-stretches.ts";
import { type Place, placeOnSlide, turnedFrame } from "../../model/place-on-slide.ts";
import { cornerPoints, pointMode, setCornerPoints, setPointMode } from "../../model/point-mode.ts";
import { adjustHandles, draggedAdjustments } from "../../model/preset-handles.ts";
import { hasGluedConnector, rerouteSelected } from "../../model/reroute.ts";
import { withGeometry, withPresetShape } from "../../model/shape-fill.ts";
import { AREA_SHAPES, galleryShape, givenShapeOf } from "../../model/shape-gallery.ts";
import { intoShape, ontoSlide } from "../../model/shape-space.ts";
import type { Point } from "../../model/turn-point.ts";
import { t } from "../../text.ts";

/** How near the outline, in points, a click adds a point to it. */
const REACH = 6;

/** The fewest points that a path has. */
const LEAST_POINTS = 2;

/** The place across and down the slide that a call gives. */
function givenPlace(args: Arguments): Point {
	return { x: slideCoordinate(args, "x"), y: slideCoordinate(args, "y") };
}

// Another shape

/** Whether shapes or text boxes are selected, and nothing else. */
function isShapeSelection(): boolean {
	const kinds = selectedObjects().map(({ kind }) => kind);
	return kinds.length > 0 && kinds.every((kind) => kind === "shape" || kind === "text-box");
}

function changeShape(args: Arguments): void {
	const { preset } = galleryShape(givenShapeOf(args, AREA_SHAPES));
	const items = selectedObjects().map((object) => ({ object }));
	batch(() => {
		setPointMode(false);
		changeObjects(items, (source) => withPresetShape(source, preset));
	});
}

// Adjustment handles

/** The selected shape where it has adjustment handles to show. Its points have squares instead while they are edited. */
export function adjustableShape(): DrawnObject | undefined {
	const object = pointMode() ? undefined : onlyShape();
	return object !== undefined && handlesOf(object).length > 0 ? object : undefined;
}

function handlesOf({ geometry, width, height }: DrawnObject) {
	return adjustHandles({ ...geometry, width, height });
}

/** Where the adjustment handles of a shape lie on the slide, in their order. */
export function handlePlaces(object: DrawnObject): Point[] {
	const place = placeOnSlide(object);
	return handlesOf(object).map(({ at }) => ontoSlide(at, object, place));
}

/** A shape as it is once one of its adjustment handles is dropped at a point of the slide. */
export function adjustedShape(object: DrawnObject, handle: number, point: Point): DrawnObject {
	const { geometry, width, height } = object;
	const to = intoShape(point, object, placeOnSlide(object));
	const adjustments = draggedAdjustments({ ...geometry, width, height }, handle, to);
	return { ...object, geometry: { ...geometry, adjustments } };
}

function adjust(args: Arguments): void {
	const object = adjustableShape();
	if (object === undefined) return;
	const handle = numberFrom(args, "handle", { least: 0, most: handlesOf(object).length - 1 });
	const { geometry } = adjustedShape(object, handle, givenPlace(args));
	changeObjects([{ object }], (source) =>
		withPresetShape(source, geometry.preset, geometry.adjustments),
	);
}

// Points

/** Where a frame in a shape, from the top-left corner of the shape's own before it is flipped and turned, lies on the slide. */
function frameOnSlide(inside: Frame, object: DrawnObject, place: Place): Place {
	const { width, height } = inside;
	const left = object.flipH ? place.width - inside.left - width : inside.left;
	const top = object.flipV ? place.height - inside.top - height : inside.top;
	const frame = { left: place.left + left, top: place.top + top, width, height };
	return turnedFrame({ ...frame, rotation: place.rotation }, place);
}

/** Has a shape's outline pass through other points, in a frame that fits it, as one change. */
function setPoints(object: DrawnObject, points: readonly PointPart[]): void {
	const parts = outlineThrough(points).filter(({ path }) => path.length > 0);
	const frame = boundsAround(parts.map(({ path }) => pathFrame(path)));
	const sites = everyPoint(points).map(({ at }) => at);
	const geometry = partsGeometry(parts, frame, sites);
	const place = frameOnSlide(frame, object, placeOnSlide(object));
	changeInFrame(object, place, (source) => withGeometry(source, geometry));
}

/** What a press while points are edited falls on: a point or one of its handles, or a place of the outline between points. */
export interface PointTarget {
	readonly point: number | null;
	/** Where on the slide Add Point adds one. */
	readonly adds: Point;
}

/** What was pressed last while points are edited. Its handles show, and the menu of a right-click acts on it. */
const [pointTarget, setPointTarget] = createSignal<PointTarget | null>(null);

export { pointTarget, setPointTarget };

/** A move of a point, or of one of its handles, to a point of the slide. */
export interface PointMove {
	readonly point: number;
	readonly handle?: PointHandle | undefined;
	readonly to: Point;
}

/** The points of a shape's outline once one of them is moved. */
export function movedPoints(object: DrawnObject, move: PointMove): readonly PointPart[] {
	const to = intoShape(move.to, object, placeOnSlide(object));
	const [points, index] = [shapePoints(object), move.point];
	if (move.handle === undefined) return withMovedPoint(points, index, to);
	const isCorner = cornerPoints().has(index);
	return withMovedHandle(points, { index, handle: move.handle, to, isCorner });
}

/** The place of a shape's outline that is nearest to a point of the slide, and that place on the slide. */
export function outlinePlace(
	object: DrawnObject,
	point: Point,
): (OutlinePlace & { readonly onSlide: Point }) | undefined {
	const place = placeOnSlide(object);
	const nearest = nearestPlace(shapePoints(object), intoShape(point, object, place));
	return nearest && { ...nearest, onSlide: ontoSlide(nearest.at, object, place) };
}

/** Where Add Point in a point's menu adds one: in the middle of the segment after it, or of the one before the end of an open path. */
export function placeBeside(object: DrawnObject, point: number): Point {
	const [points, place] = [shapePoints(object), placeOnSlide(object)];
	let start = 0;
	let middle = everyPoint(points)[point]?.at ?? [0, 0];
	for (const path of points.flatMap(({ paths }) => paths)) {
		const near = segmentsOf(path).findLast(({ index }) => start + index <= point);
		if (near !== undefined && start <= point) middle = pointAlong(segmentPoints(near), 0.5);
		start += path.points.length;
	}
	return ontoSlide(middle, object, place);
}

/** The point that a call names. Throws when the outline has none there. */
function givenPoint(args: Arguments, object: DrawnObject): number {
	return numberFrom(args, "point", {
		least: 0,
		most: everyPoint(shapePoints(object)).length - 1,
	});
}

function editPoints(args: Arguments): void {
	const isOn = optionalFlag(args, "on") ?? !pointMode();
	const name = onlyShape()?.name;
	batch(() => {
		// The points are those of the shape, whose text is no longer edited.
		if (isOn && name !== undefined && editedText() !== null) selectObjects([name]);
		setPointTarget(null);
		setPointMode(isOn);
	});
}

function givenHandle(args: Arguments, object: DrawnObject, point: number): PointHandle | undefined {
	if (args.handle === undefined) return undefined;
	const handle = givenChoice(args, "handle", POINT_HANDLES);
	if (everyPoint(shapePoints(object))[point]?.[handle] !== undefined) return handle;
	throw new Error(t("problem.no-point-handle"));
}

function movePoint(object: DrawnObject, args: Arguments): void {
	const point = givenPoint(args, object);
	const to = givenPlace(args);
	setPoints(object, movedPoints(object, { point, handle: givenHandle(args, object, point), to }));
}

/** Changes how many points an outline has, so that what was known of them by their numbers no longer holds. */
function setOtherPoints(object: DrawnObject, points: readonly PointPart[]): void {
	batch(() => {
		setPoints(object, points);
		setCornerPoints(new Set<number>());
		setPointTarget(null);
	});
}

function addPoint(object: DrawnObject, args: Arguments): void {
	const place = outlinePlace(object, givenPlace(args));
	if (place === undefined || place.distance > REACH) {
		throw new Error(t("problem.off-outline"));
	}
	if (place.share === 0 || place.share === 1) throw new Error(t("problem.point-there"));
	setOtherPoints(object, withAddedPoint(shapePoints(object), place));
}

function deletePoint(object: DrawnObject, args: Arguments): void {
	const [points, point] = [shapePoints(object), givenPoint(args, object)];
	if (pointsBeside(points, point) <= LEAST_POINTS) {
		throw new Error(t("problem.least-points", { least: LEAST_POINTS }));
	}
	setOtherPoints(object, withoutPoint(points, point));
}

function setPointType(object: DrawnObject, args: Arguments): void {
	const point = givenPoint(args, object);
	const type = givenChoice(args, "type", POINT_TYPES);
	const corners = new Set(cornerPoints());
	if (type === "corner") corners.add(point);
	else corners.delete(point);
	batch(() => {
		setCornerPoints(corners);
		// A Corner Point keeps its handles, and only moves them apart from now on.
		if (type !== "corner") setPoints(object, withPointType(shapePoints(object), point, type));
	});
}

// Commands

/** A command on a point of the outline being edited, and so disabled while none is. Another outline has other points, so it is not repeated. */
function onPoints(run: (object: DrawnObject, args: Arguments) => void): Command {
	return {
		run(args) {
			const object = pointedShape();
			if (object !== undefined) run(object, args);
		},
		disabled: () => pointedShape() === undefined,
		repeats: () => null,
	};
}

export const commands: Commands = {
	"shape.change": { run: changeShape, disabled: () => !isShapeSelection() },
	"shape.adjust": {
		run: adjust,
		disabled: () => adjustableShape() === undefined,
		repeats: () => null,
	},
	"shape.edit-points": { run: editPoints, disabled: () => onlyShape() === undefined },
	"shape.move-point": onPoints(movePoint),
	"shape.add-point": onPoints(addPoint),
	"shape.delete-point": onPoints(deletePoint),
	"shape.point-type": onPoints(setPointType),
	"shape.reroute": { run: rerouteSelected, disabled: () => !hasGluedConnector() },
};
