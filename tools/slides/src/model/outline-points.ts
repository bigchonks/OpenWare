import { type OutlinePath, type PathPoint, pathData } from "./outline-path.ts";
import { isNear } from "./path-corners.ts";
import type { OutlinePart } from "./shape-outline.ts";

/** A point that an outline passes through, with the handles that bend its way there and on. A side without one is straight unless the point at its other end bends it. */
export interface OutlinePoint {
	readonly at: PathPoint;
	readonly before?: PathPoint | undefined;
	readonly after?: PathPoint | undefined;
}

/** Points that an outline passes through without lifting the pen. */
export interface PointPath {
	readonly points: readonly OutlinePoint[];
	readonly isClosed: boolean;
}

/** A part of a shape as the points of its paths. */
export interface PointPart extends Omit<OutlinePart, "path"> {
	readonly paths: readonly PointPath[];
}

type Step = OutlinePath[number];

/** Adds a line or a curve to the end of a path. A line to where the path is already adds nothing. */
function addStep(points: OutlinePoint[], { command, points: given }: Step): void {
	const last = points.at(-1);
	const end = given.at(-1);
	if (last === undefined || end === undefined) return;
	if (command === "L") {
		if (!isNear(last.at, end)) points.push({ at: end });
		return;
	}
	const [after, before] = given;
	points.splice(-1, 1, { ...last, after }, { at: end, before });
}

/** A path closed: a last point that is where the first one is becomes one with it. */
function closed(points: readonly OutlinePoint[]): PointPath {
	const [first, last] = [points[0], points.at(-1)];
	if (first === undefined || last === undefined) return { points, isClosed: true };
	if (points.length < 3 || !isNear(first.at, last.at)) return { points, isClosed: true };
	const joined = { ...first, before: last.before };
	return { points: [joined, ...points.slice(1, -1)], isClosed: true };
}

/** The points that a path passes through, for each time the pen is set down. */
function pathPoints(path: OutlinePath): PointPath[] {
	const found: PointPath[] = [];
	let points: OutlinePoint[] = [];
	const finish = (done: PointPath) => {
		if (done.points.length > 1) found.push(done);
	};
	for (const step of path) {
		if (step.command === "M") {
			finish({ points, isClosed: false });
			points = step.points.map((at) => ({ at }));
		} else if (step.command === "Z") {
			finish(closed(points));
			// What follows without a move starts where the closed path did.
			points = points.slice(0, 1).map(({ at }) => ({ at }));
		} else {
			addStep(points, step);
		}
	}
	finish({ points, isClosed: false });
	return found;
}

/** Whether a part is the edge of the one before it, which has a fill alone. */
function isEdgeOf(part: OutlinePart, before: OutlinePart | undefined): before is OutlinePart {
	if (before === undefined || before.isStroked || part.isFilled) return false;
	return pathData(part.path) === pathData(before.path);
}

/** The parts with each fill and the edge drawn along it as one, so that their points are there once. */
function withEdges(parts: readonly OutlinePart[]): OutlinePart[] {
	const joined: OutlinePart[] = [];
	for (const part of parts) {
		const before = joined.at(-1);
		if (isEdgeOf(part, before)) joined.splice(-1, 1, { ...before, isStroked: true });
		else joined.push(part);
	}
	return joined;
}

/** The parts of a shape as the points of their paths. */
export function outlinePoints(parts: readonly OutlinePart[]): PointPart[] {
	return withEdges(parts).map(({ path, ...look }) => ({ ...look, paths: pathPoints(path) }));
}

/** Two points of a path that follow each other, from the one at `index` on. */
export interface Segment {
	readonly index: number;
	readonly from: OutlinePoint;
	readonly to: OutlinePoint;
}

/** The segments of a path in order. That of a closed one from its last point to its first comes last. */
export function segmentsOf({ points, isClosed }: PointPath): Segment[] {
	return points.flatMap((from, index) => {
		const to = points[index + 1] ?? (isClosed ? points[0] : undefined);
		return to === undefined ? [] : [{ index, from, to }];
	});
}

/** The ends of a segment, with its control points between them if it bends. */
export function segmentPoints({ from, to }: Segment): readonly PathPoint[] {
	if (from.after === undefined && to.before === undefined) return [from.at, to.at];
	return [from.at, from.after ?? from.at, to.before ?? to.at, to.at];
}

function segmentStep(segment: Segment): Step {
	const [, ...points] = segmentPoints(segment);
	return { command: points.length === 1 ? "L" : "C", points };
}

/** The path through points. */
function pathOf(path: PointPath): OutlinePath {
	const [first] = path.points;
	const steps = segmentsOf(path).map(segmentStep);
	// Closing the path draws the line back to its start.
	const drawn = path.isClosed && steps.at(-1)?.command === "L" ? steps.slice(0, -1) : steps;
	const start: Step = { command: "M", points: first === undefined ? [] : [first.at] };
	return [start, ...drawn, ...(path.isClosed ? [{ command: "Z" as const, points: [] }] : [])];
}

/** The parts of a shape that pass through points. */
export function outlineThrough(parts: readonly PointPart[]): OutlinePart[] {
	return parts.map(({ paths, ...look }) => ({ ...look, path: paths.flatMap(pathOf) }));
}

/** Every point of an outline, in the order in which commands count them. */
export function everyPoint(parts: readonly PointPart[]): OutlinePoint[] {
	return parts.flatMap(({ paths }) => paths.flatMap(({ points }) => points));
}
