import { batch } from "solid-js";
import { changeObjects } from "./change-objects.ts";
import { type Ends, endsAt } from "./connector-ends.ts";
import { idOf } from "./copy-objects.ts";
import { currentSlide } from "./document.ts";
import { ENDS, type End, type Glue, type Glues, gluesOf, withGlues } from "./glue.ts";
import { withoutStep } from "./history.ts";
import { moveEnds } from "./move-ends.ts";
import { nearestOf, sitesOf } from "./nearest-site.ts";
import { findObject } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import { type PlacedObject, placedObjects } from "./placed-objects.ts";
import { readPresentation } from "./presentation.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";
import { isSameElement } from "./xml.ts";

/** How far a point moves, in points, before it counts as moved, as files round where things lie. */
const STILL = 0.05;

/** The objects of a slide by their ids. */
type ById = ReadonlyMap<string, PlacedObject>;

/** What becomes of a connector after a change: where its ends go, and what they are glued to where that is not as it was. */
interface Outcome {
	readonly object: DrawnObject;
	readonly ends?: Ends;
	readonly glues?: Glues;
}

function byId(objects: readonly DrawnObject[]): ById {
	return new Map(placedObjects(objects).map((placed) => [idOf(placed.object), placed]));
}

function isApart(one: Point, other: Point): boolean {
	return Math.hypot(one.x - other.x, one.y - other.y) > STILL;
}

/** Where a point of an object goes with it as the object is moved, resized, turned or flipped. */
function carriedPoint(point: Point, before: PlacedObject, after: PlacedObject): Point {
	const [from, to] = [centreOf(before.place), centreOf(after.place)];
	const seen = turnPoint(point, from, -before.place.rotation);
	const carried = (away: number, sizes: readonly [number, number], isFlipped: boolean) => {
		const [was, is] = sizes;
		return away * (was === 0 ? 1 : is / was) * (isFlipped ? -1 : 1);
	};
	const x = carried(
		seen.x - from.x,
		[before.place.width, after.place.width],
		before.object.flipH !== after.object.flipH,
	);
	const y = carried(
		seen.y - from.y,
		[before.place.height, after.place.height],
		before.object.flipV !== after.object.flipV,
	);
	return turnPoint({ x: to.x + x, y: to.y + y }, to, after.place.rotation);
}

type Geometry = DrawnObject["geometry"];

/** Whether a shape became another one, whose connection sites are not those it had. */
function isOtherShape(before: Geometry, after: Geometry): boolean {
	if (before.preset !== after.preset) return true;
	const [was, is] = [before.custom, after.custom];
	return was !== undefined && is !== undefined && !isSameElement(was, is);
}

/** Whether a shape's adjustments changed, which moves its connection sites. */
function isAdjusted(before: Geometry, after: Geometry): boolean {
	const names = Object.keys({ ...before.adjustments, ...after.adjustments });
	return names.some((name) => before.adjustments[name] !== after.adjustments[name]);
}

/** An end that goes with the shape it is glued to: where to, and what it is glued to there. */
interface CarriedEnd {
	readonly point: Point;
	readonly glue: Glue;
}

/** The connection site that an end goes to as the outline of its shape changes: the same one, or on another shape the one nearest to where it was. */
function siteAfter(end: Point, glue: Glue, before: PlacedObject, after: PlacedObject) {
	const [was, is] = [before.object.geometry, after.object.geometry];
	if (isOtherShape(was, is)) {
		return nearestOf(sitesOf(after), end);
	}
	return isAdjusted(was, is) ? sitesOf(after)[glue.site] : undefined;
}

function carriedEnd(end: Point, glue: Glue, before: PlacedObject, after: PlacedObject): CarriedEnd {
	const site = siteAfter(end, glue, before, after);
	if (site === undefined) return { point: carriedPoint(end, before, after), glue };
	return { point: site.point, glue: { id: glue.id, site: site.site } };
}

/** The ends that were glued before a change and still are to the same place, and where it went. */
function carriedEnds(connector: PlacedObject, then: ById, now: ById): Map<End, CarriedEnd> {
	const before = then.get(idOf(connector.object));
	if (before === undefined) return new Map();
	const [was, is] = [gluesOf(before.object.source), gluesOf(connector.object.source)];
	const ends = endsAt(before.place, before.object);
	const carried = ENDS.flatMap((end) => {
		const [old, glue] = [was[end], is[end]];
		const isKept = glue !== undefined && old?.id === glue.id && old.site === glue.site;
		const [from, to] = isKept ? [then.get(glue.id), now.get(glue.id)] : [];
		if (glue === undefined || from === undefined || to === undefined) return [];
		return [[end, carriedEnd(ends[end], glue, from, to)] as const];
	});
	return new Map(carried);
}

/** What becomes of a connector: it follows the objects that it joins, and an end dragged off one that stayed comes loose. */
function outcomeOf(connector: PlacedObject, then: ById, now: ById): Outcome[] {
	const { object, place } = connector;
	const carried = carriedEnds(connector, then, now);
	const before = then.get(idOf(object));
	if (carried.size === 0 || before === undefined) return [];
	const [was, is] = [endsAt(before.place, before.object), endsAt(place, object)];
	const glued = gluesOf(object.source);
	const isReglued = [...carried].some(([end, { glue }]) => glue.site !== glued[end]?.site);
	const reglued = {
		glues: { ...glued, ...Object.fromEntries([...carried].map(([end, { glue }]) => [end, glue])) },
	};
	const isOff = (end: End) => isApart(carried.get(end)?.point ?? is[end], is[end]);
	if (!ENDS.some(isOff)) return isReglued ? [{ object, ...reglued }] : [];
	const isFollowing = [...carried].some(([end, { point }]) => isApart(point, was[end]));
	if (isFollowing) {
		const moved = Object.fromEntries([...carried].map(([end, { point }]) => [end, point]));
		return [{ object, ends: { ...is, ...moved }, ...(isReglued ? reglued : {}) }];
	}
	const kept = Object.entries(glued).filter(([end]) => !isOff(end as End));
	return [{ object, glues: Object.fromEntries(kept) }];
}

/** Glues connectors as their outcomes tell. They are asked for anew, as moving their ends made new ones. */
function setGlues(outcomes: readonly Outcome[]): void {
	const reglued = outcomes.flatMap(({ object: { name }, glues }) => {
		const object = findObject(name);
		return object === undefined || glues === undefined ? [] : [{ object, glues }];
	});
	changeObjects(reglued, (source, { glues }) => withGlues(source, glues));
}

/** Has the connectors of the current slide follow the objects they are glued to where these moved since the presentation was `before`, as part of the step that moved them. */
export function followShapes(before: OfficePackage): void {
	const slide = currentSlide();
	const earlier = readPresentation(before).slides.find(({ path }) => path === slide?.path);
	if (slide === undefined || earlier === undefined || slide.objects === earlier.objects) return;
	const now = byId(slide.objects);
	const connectors = [...now.values()].filter(
		({ object }) => object.kind === "connector" && Object.keys(gluesOf(object.source)).length > 0,
	);
	if (connectors.length === 0) return;
	const then = byId(earlier.objects);
	const outcomes = connectors.flatMap((connector) => outcomeOf(connector, then, now));
	const moved = outcomes.flatMap(({ object, ends }) => (ends ? [[object, ends] as const] : []));
	withoutStep(() =>
		batch(() => {
			moveEnds(new Map(moved));
			setGlues(outcomes);
		}),
	);
}
