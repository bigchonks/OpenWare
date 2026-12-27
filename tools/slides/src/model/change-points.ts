import type { PathPoint } from "./outline-path.ts";
import {
	type OutlinePoint,
	type PointPart,
	type PointPath,
	type Segment,
	segmentPoints,
	segmentsOf,
} from "./outline-points.ts";
import { pointAlong } from "./path-stretches.ts";

/** How an outline passes through a point: with handles in a line of equal length, in a line of their own lengths, or that move on their own. */
export const POINT_TYPES = ["smooth", "straight", "corner"] as const;
export type PointType = (typeof POINT_TYPES)[number];

/** The handles of a point, by the side of it whose segment they bend. */
export const POINT_HANDLES = ["before", "after"] as const;
export type PointHandle = (typeof POINT_HANDLES)[number];

/** How far along a straight segment the handle of a point on it lies, as long as the segment stays as it was. */
const HANDLE_SHARE = 1 / 3;

/** How far apart, in points, handles count as being in line, or as equally long. */
const NEAR = 0.05;

/** In how many steps the nearest place of a curve is looked for, and how many times between two of them. */
const LOOKS = 24;
const REFINEMENTS = 30;

function plus([x, y]: PathPoint, [across, down]: PathPoint, times = 1): PathPoint {
	return [x + across * times, y + down * times];
}

function minus(one: PathPoint, other: PathPoint): PathPoint {
	return plus(one, other, -1);
}

function lengthOf(way: PathPoint): number {
	return Math.hypot(...way);
}

/** A way of length 1 in the direction of another, or undefined for one that leads nowhere. */
function direction(way: PathPoint): PathPoint | undefined {
	const length = lengthOf(way);
	return length < NEAR ? undefined : [way[0] / length, way[1] / length];
}

/** Changes the path that holds the point at `index`, as commands count points. `change` is given the point's place in its path. */
function changePath(
	parts: readonly PointPart[],
	index: number,
	change: (path: PointPath, place: number) => PointPath,
): PointPart[] {
	let start = 0;
	return parts.map((part) => ({
		...part,
		paths: part.paths.map((path) => {
			const place = index - start;
			start += path.points.length;
			return place >= 0 && place < path.points.length ? change(path, place) : path;
		}),
	}));
}

function withPoint(path: PointPath, place: number, point: OutlinePoint): PointPath {
	return { ...path, points: path.points.with(place, point) };
}

/** An outline with one of its points somewhere else, and its handles moved along. */
export function withMovedPoint(
	parts: readonly PointPart[],
	index: number,
	to: PathPoint,
): PointPart[] {
	return changePath(parts, index, (path, place) => {
		const point = path.points[place];
		if (point === undefined) return path;
		const move = minus(to, point.at);
		return withPoint(path, place, {
			at: to,
			before: point.before && plus(point.before, move),
			after: point.after && plus(point.after, move),
		});
	});
}

// Handles

/** How an outline passes through a point, as its handles lie. */
function pointType({ at, before, after }: OutlinePoint): PointType {
	if (before === undefined || after === undefined) return "corner";
	const [back, on] = [minus(before, at), minus(after, at)];
	const [backward, forward] = [direction(back), direction(on)];
	if (backward === undefined || forward === undefined) return "corner";
	if (lengthOf(plus(backward, forward)) > NEAR) return "corner";
	return Math.abs(lengthOf(back) - lengthOf(on)) < NEAR ? "smooth" : "straight";
}

/** A move of one handle of a point. */
export interface HandleMove {
	readonly index: number;
	readonly handle: PointHandle;
	readonly to: PathPoint;
	/** Whether the other handle stays as it is, however the two lie. */
	readonly isCorner: boolean;
}

/** An outline with a handle of one of its points somewhere else. The other one of a Smooth or Straight Point turns with it. */
export function withMovedHandle(
	parts: readonly PointPart[],
	{ index, handle, to, isCorner }: HandleMove,
): PointPart[] {
	return changePath(parts, index, (path, place) => {
		const point = path.points[place];
		if (point === undefined) return path;
		const moved = { ...point, [handle]: to };
		const otherName = handle === "before" ? "after" : "before";
		const other = point[otherName];
		const type = isCorner ? "corner" : pointType(point);
		const way = direction(minus(point.at, to));
		if (type === "corner" || other === undefined || way === undefined) {
			return withPoint(path, place, moved);
		}
		const reach = lengthOf(minus(type === "smooth" ? to : other, point.at));
		return withPoint(path, place, { ...moved, [otherName]: plus(point.at, way, reach) });
	});
}

/** The points before and after one in its path. An end of an open path has none on that side. */
function neighbours({ points, isClosed }: PointPath, place: number) {
	return {
		before: points[place - 1] ?? (isClosed ? points.at(-1) : undefined),
		after: points[place + 1] ?? (isClosed ? points[0] : undefined),
	};
}

/** How long a point's handle is on a side, or would be on one that has none, or 0 where no segment is. */
function handleLength({ at }: OutlinePoint, handle?: PathPoint, neighbour?: OutlinePoint): number {
	if (handle !== undefined) return lengthOf(minus(handle, at));
	return neighbour === undefined ? 0 : lengthOf(minus(neighbour.at, at)) * HANDLE_SHARE;
}

/** The point with its handles in a line, which runs as they did together, or from one neighbour toward the other. */
function inLine(path: PointPath, place: number, type: "smooth" | "straight"): PointPath {
	const point = path.points[place];
	if (point === undefined) return path;
	const { at, before, after } = point;
	const beside = neighbours(path, place);
	const way =
		direction(minus(after ?? at, before ?? at)) ??
		direction(minus(beside.after?.at ?? at, beside.before?.at ?? at));
	if (way === undefined) return path;
	const own = {
		before: handleLength(point, before, beside.before),
		after: handleLength(point, after, beside.after),
	};
	const count = Object.values(beside).filter((each) => each !== undefined).length;
	const even = (own.before + own.after) / Math.max(1, count);
	const reach = type === "smooth" ? { before: even, after: even } : own;
	return withPoint(path, place, {
		at,
		before: beside.before && plus(at, way, -reach.before),
		after: beside.after && plus(at, way, reach.after),
	});
}

/** An outline that passes through one of its points in another way. The handles of a Corner Point stay where they are. */
export function withPointType(
	parts: readonly PointPart[],
	index: number,
	type: PointType,
): readonly PointPart[] {
	if (type === "corner") return parts;
	return changePath(parts, index, (path, place) => inLine(path, place, type));
}

// Deleting and adding

/** How many points the path that holds the one at `index` has. */
export function pointsBeside(parts: readonly PointPart[], index: number): number {
	let count = 0;
	changePath(parts, index, (path) => {
		count = path.points.length;
		return path;
	});
	return count;
}

/** The points of an open path without handles past its ends, where nothing bends. */
function withPlainEnds(points: readonly OutlinePoint[]): OutlinePoint[] {
	return points.map((point, place) => ({
		at: point.at,
		before: place === 0 ? undefined : point.before,
		after: place === points.length - 1 ? undefined : point.after,
	}));
}

/** An outline without one of its points. The segments on its sides become one. */
export function withoutPoint(parts: readonly PointPart[], index: number): PointPart[] {
	return changePath(parts, index, (path, place) => {
		const points = path.points.toSpliced(place, 1);
		return { ...path, points: path.isClosed ? points : withPlainEnds(points) };
	});
}

/** The place of an outline that is nearest to a point. */
export interface OutlinePlace {
	/** The point that the segment there starts from, as commands count points. */
	readonly index: number;
	/** How much of the segment is before it, from 0 to 1. */
	readonly share: number;
	readonly at: PathPoint;
	readonly distance: number;
}

/** How much of a line is before its place nearest to a point. */
function shareOfLine(from: PathPoint, to: PathPoint, point: PathPoint): number {
	const [way, there] = [minus(to, from), minus(point, from)];
	const square = way[0] ** 2 + way[1] ** 2;
	const share = square === 0 ? 0 : (way[0] * there[0] + way[1] * there[1]) / square;
	return Math.max(0, Math.min(1, share));
}

/** How much of a curve is before its place nearest to a point: looked for at even steps, then ever closer about the best of them. */
function shareOfCurve(curve: readonly PathPoint[], point: PathPoint): number {
	const distance = (share: number) => lengthOf(minus(pointAlong(curve, share), point));
	const nearest = (shares: readonly number[]) =>
		shares.reduce((best, share) => (distance(share) < distance(best) ? share : best));
	let share = nearest(Array.from({ length: LOOKS + 1 }, (_, step) => step / LOOKS));
	let gap = 1 / LOOKS;
	for (let step = 0; step < REFINEMENTS; step++) {
		gap /= 2;
		share = nearest([share, Math.max(0, share - gap), Math.min(1, share + gap)]);
	}
	return share;
}

function placeOn(segment: Segment, start: number, point: PathPoint): OutlinePlace {
	const points = segmentPoints(segment);
	const { from, to, index } = segment;
	const isLine = points.length === 2;
	const share = isLine ? shareOfLine(from.at, to.at, point) : shareOfCurve(points, point);
	const at = pointAlong(points, share);
	return { index: start + index, share, at, distance: lengthOf(minus(at, point)) };
}

/** The place of an outline that is nearest to a point, or undefined for an outline without segments. */
export function nearestPlace(
	parts: readonly PointPart[],
	point: PathPoint,
): OutlinePlace | undefined {
	let start = 0;
	let nearest: OutlinePlace | undefined;
	for (const path of parts.flatMap(({ paths }) => paths)) {
		for (const segment of segmentsOf(path)) {
			const place = placeOn(segment, start, point);
			if (nearest === undefined || place.distance < nearest.distance) nearest = place;
		}
		start += path.points.length;
	}
	return nearest;
}

/** A segment's two ends and the point between them that splits it there, bent so that the outline runs as it did. */
function splitSegment(segment: Segment, share: number): OutlinePoint[] {
	const { from, to } = segment;
	const [start, first, second, end] = segmentPoints(segment);
	const isCurve = second !== undefined && end !== undefined;
	if (!isCurve || start === undefined || first === undefined) {
		return [from, { at: pointAlong([from.at, to.at], share) }, to];
	}
	const middle = {
		before: pointAlong([start, first, second], share),
		at: pointAlong([start, first, second, end], share),
		after: pointAlong([first, second, end], share),
	};
	return [
		{ ...from, after: pointAlong([start, first], share) },
		middle,
		{ ...to, before: pointAlong([second, end], share) },
	];
}

/** An outline with a point more, at a place of it. */
export function withAddedPoint(
	parts: readonly PointPart[],
	{ index, share }: Pick<OutlinePlace, "index" | "share">,
): PointPart[] {
	return changePath(parts, index, (path, place) => {
		const segment = segmentsOf(path).find((each) => each.index === place);
		if (segment === undefined) return path;
		const [from, added, to] = splitSegment(segment, share);
		if (from === undefined || added === undefined || to === undefined) return path;
		const next = (place + 1) % path.points.length;
		const points = path.points.with(place, from).with(next, to);
		return { ...path, points: points.toSpliced(place + 1, 0, added) };
	});
}
