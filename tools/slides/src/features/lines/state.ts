import { batch } from "solid-js";
import { addObject } from "../../model/add-object.ts";
import { givenChoice, optionalFlag, SLIDE_REACH, slideCoordinate } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import { forgetChosenShape } from "../../model/chosen-shape.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { type Ends, endsAt } from "../../model/connector-ends.ts";
import { drawnPath } from "../../model/drawn-path.ts";
import { freeformElement } from "../../model/drawn-shape.ts";
import { freeformGeometry, pathFrame } from "../../model/freeform.ts";
import { ENDS, type End, gluesOf, withGlues } from "../../model/glue.ts";
import { moveEnds } from "../../model/move-ends.ts";
import { nearestSite, type Site } from "../../model/nearest-site.ts";
import { newObjectFormat } from "../../model/new-object-format.ts";
import { findObject, onlySelected } from "../../model/object-selection.ts";
import type { DrawnObject } from "../../model/objects.ts";
import type { PathPoint } from "../../model/outline-path.ts";
import { placeOnSlide } from "../../model/place-on-slide.ts";
import {
	galleryName,
	galleryShape,
	type ShapeId,
	shapeObjectName,
} from "../../model/shape-gallery.ts";
import { onSlide } from "../../model/slide-command.ts";
import type { Point } from "../../model/turn-point.ts";
import { t } from "../../text.ts";

/** The most points that a path is drawn through. */
export const MOST_POINTS = 10_000;

/** The shapes that are drawn from points. */
const PATHS: readonly ShapeId[] = ["curve", "freeform-shape", "freeform-scribble"];

const UNTURNED = { flipH: false, flipV: false };

function isPlace(value: unknown): value is PathPoint {
	const { least, most } = SLIDE_REACH;
	const isCoordinate = (each: unknown) => typeof each === "number" && each >= least && each <= most;
	return Array.isArray(value) && value.length === 2 && value.every(isCoordinate);
}

function isSamePoint(one: PathPoint | undefined, other: PathPoint | undefined): boolean {
	return one?.[0] === other?.[0] && one?.[1] === other?.[1];
}

/** The points of a path that an argument holds. Throws when it holds anything else, or none that draw something. */
function givenPoints({ points }: Arguments): readonly PathPoint[] {
	const isList = Array.isArray(points) && points.length <= MOST_POINTS && points.every(isPlace);
	const places: readonly PathPoint[] = isList ? points : [];
	if (places.some((place) => !isSamePoint(place, places[0]))) return places;
	throw new Error(t("problem.path-points", { most: MOST_POINTS }));
}

/** The points of a closed path, without a last one that is the first again. Throws when they enclose nothing. */
function closedPoints(points: readonly PathPoint[]): readonly PathPoint[] {
	const around = isSamePoint(points.at(-1), points[0]) ? points.slice(0, -1) : points;
	if (around.length >= 3) return around;
	throw new Error(t("problem.path-end"));
}

/** The shape drawn from points that an argument names. Throws when it names none. */
function givenPath(args: Arguments): ShapeId {
	const name = givenChoice(args, "shape", PATHS.map(galleryName));
	return PATHS.find((id) => galleryName(id) === name) ?? "freeform-shape";
}

/** Where connectors join a path: at each point that was clicked, or at the ends of one that was dragged. */
function sitesOf(id: ShapeId, points: readonly PathPoint[]): readonly PathPoint[] {
	return galleryShape(id).path === "scribble"
		? [...points.slice(0, 1), ...points.slice(-1)]
		: points;
}

function drawPath(args: Arguments): string | undefined {
	const id = givenPath(args);
	const isClosed = optionalFlag(args, "closed") ?? false;
	const given = givenPoints(args);
	const points = isClosed ? closedPoints(given) : given;
	const path = drawnPath(galleryShape(id).path ?? "corners", points, isClosed);
	const frame = pathFrame(path);
	const geometry = freeformGeometry(path, frame, sitesOf(id, points));
	forgetChosenShape();
	const { pack, format } = newObjectFormat(isClosed ? "shape" : "open-shape");
	return addObject(
		shapeObjectName(id),
		(identity) =>
			format(freeformElement({ identity, frame: { ...frame, ...UNTURNED }, geometry, isClosed })),
		false,
		pack,
	);
}

/** The line or connector that is all that is selected, or undefined while none is. */
export function selectedLine(): DrawnObject | undefined {
	const object = onlySelected();
	return object?.kind === "connector" ? object : undefined;
}

/** Where the ends of a line of the current slide lie on it. */
export function endsOf(line: DrawnObject): Ends {
	return endsAt(placeOnSlide(line), line);
}

/** Whether an end of a line is glued to an object. */
export function isGlued(line: DrawnObject, end: End): boolean {
	return gluesOf(line.source)[end] !== undefined;
}

/** The connection site that an end of a line dropped at a point is glued to: none that the other end is glued to. */
function siteFor(line: DrawnObject, end: End, point: Point): Site | undefined {
	const site = nearestSite(point);
	const other = gluesOf(line.source)[end === "start" ? "end" : "start"];
	return site?.id === other?.id && site?.site === other?.site ? undefined : site;
}

/** Where the ends of a line lie once one of them is dropped at a point. */
export function endsWith(line: DrawnObject, end: End, point: Point): Ends {
	return { ...endsOf(line), [end]: siteFor(line, end, point)?.point ?? point };
}

function moveEnd(args: Arguments): void {
	const line = selectedLine();
	const end = givenChoice(args, "end", ENDS);
	const point = { x: slideCoordinate(args, "x"), y: slideCoordinate(args, "y") };
	if (line === undefined) throw new Error(t("problem.select-line"));
	const site = siteFor(line, end, point);
	const { [end]: _, ...others } = gluesOf(line.source);
	const glues =
		site === undefined ? others : { ...others, [end]: { id: site.id, site: site.site } };
	const ends = endsWith(line, end, point);
	batch(() => {
		moveEnds(new Map([[line, ends]]));
		const object = findObject(line.name);
		if (object !== undefined) {
			changeObjects([{ object }], (source) => withGlues(source, glues));
		}
	});
}

/** A command that acts on one selected line, and so is disabled while there is none. */
function onLine(run: Command["run"]): Command {
	return { run, disabled: () => selectedLine() === undefined };
}

export const commands: Commands = {
	"shape.draw-path": onSlide(drawPath),
	// An end is dropped where it fits the line that it was dragged on alone.
	"shape.move-end": { ...onLine(moveEnd), repeats: () => null },
};
