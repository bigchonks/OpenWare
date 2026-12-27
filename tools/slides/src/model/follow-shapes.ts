import { batch } from "solid-js";
import { changeObjects } from "./change-objects.ts";
import { type Ends, endsAt } from "./connector-ends.ts";
import { idOf } from "./copy-objects.ts";
import { currentSlide } from "./document.ts";
import { ENDS, type End, type Glues, gluesOf, withGlues } from "./glue.ts";
import { withoutStep } from "./history.ts";
import { moveEnds } from "./move-ends.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import { type PlacedObject, placedObjects } from "./placed-objects.ts";
import { readPresentation } from "./presentation.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

/** How far a point moves, in points, before it counts as moved, as files round where things lie. */
const STILL = 0.05;

/** The objects of a slide by their ids. */
type ById = ReadonlyMap<string, PlacedObject>;

/** What becomes of a connector after a change: where its ends go, or the glue that it keeps. */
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

/** The ends that were glued before a change and still are to the same place, and where it went. */
function carriedEnds(connector: PlacedObject, then: ById, now: ById): Map<End, Point> {
	const before = then.get(idOf(connector.object));
	if (before === undefined) return new Map();
	const [was, is] = [gluesOf(before.object.source), gluesOf(connector.object.source)];
	const ends = endsAt(before.place, before.object);
	const carried = ENDS.flatMap((end) => {
		const [old, glue] = [was[end], is[end]];
		const isKept = glue !== undefined && old?.id === glue.id && old.site === glue.site;
		const [from, to] = isKept ? [then.get(glue.id), now.get(glue.id)] : [];
		if (from === undefined || to === undefined) return [];
		return [[end, carriedPoint(ends[end], from, to)] as const];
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
	const isOff = (end: End) => isApart(carried.get(end) ?? is[end], is[end]);
	if (!ENDS.some(isOff)) return [];
	const isFollowing = [...carried].some(([end, point]) => isApart(point, was[end]));
	if (isFollowing) return [{ object, ends: { ...is, ...Object.fromEntries(carried) } }];
	const kept = Object.entries(gluesOf(object.source)).filter(([end]) => !isOff(end as End));
	return [{ object, glues: Object.fromEntries(kept) }];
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
	const loosened = outcomes.flatMap(({ object, glues }) => (glues ? [{ object, glues }] : []));
	withoutStep(() =>
		batch(() => {
			changeObjects(loosened, (source, { glues }) => withGlues(source, glues));
			moveEnds(new Map(moved));
		}),
	);
}
