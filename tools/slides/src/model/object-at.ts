import { currentSlide } from "./document.ts";
import type { DrawnObject } from "./objects.ts";
import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

/** How far beside a line a press still takes hold of it, in points. */
const LINE_REACH = 6;
/** How far outside its frame a press takes hold of any other object, as files round where it lies. */
const FRAME_REACH = 0.5;
/** Into how many straight pieces a curve is cut to tell how near a point is. */
const CURVE_PIECES = 8;

/** The point a share of the way along a cubic curve. */
function pointOnCurve(from: PathPoint, points: readonly PathPoint[], share: number): PathPoint {
	const [first = from, second = from, end = from] = points;
	const rest = 1 - share;
	const along = (axis: 0 | 1) =>
		rest ** 3 * from[axis] +
		3 * rest ** 2 * share * first[axis] +
		3 * rest * share ** 2 * second[axis] +
		share ** 3 * end[axis];
	return [along(0), along(1)];
}

/** The corners of a path, with its curves cut into straight pieces. */
function cornersOf(path: OutlinePath): PathPoint[] {
	const corners: PathPoint[] = [];
	for (const { command, points } of path) {
		const from = corners.at(-1);
		if (command !== "C" || from === undefined) corners.push(...points);
		else {
			for (let piece = 1; piece <= CURVE_PIECES; piece += 1) {
				corners.push(pointOnCurve(from, points, piece / CURVE_PIECES));
			}
		}
	}
	return corners;
}

/** How far a point is from the straight piece between two others. */
function distanceTo({ x, y }: Point, [fromX, fromY]: PathPoint, [toX, toY]: PathPoint): number {
	const [across, down] = [toX - fromX, toY - fromY];
	const length = across ** 2 + down ** 2;
	const share = length === 0 ? 0 : ((x - fromX) * across + (y - fromY) * down) / length;
	const held = Math.max(0, Math.min(1, share));
	return Math.hypot(x - fromX - across * held, y - fromY - down * held);
}

/** Whether a point, seen from an unturned line, lies on it or a little beside it. */
function isOnLine(line: DrawnObject, { x, y }: Point): boolean {
	const { left, top, width, height, flipH, flipV } = line;
	const seen = {
		x: flipH ? left + width - x : x - left,
		y: flipV ? top + height - y : y - top,
	};
	return presetOutline({ ...line.geometry, width, height }).some(({ path }) => {
		const corners = cornersOf(path);
		return corners.some((corner, index) => {
			const before = corners[index - 1] ?? corner;
			return distanceTo(seen, before, corner) <= LINE_REACH;
		});
	});
}

function isInFrame({ left, top, width, height }: DrawnObject, { x, y }: Point): boolean {
	const [across, down] = [x - left, y - top];
	const isAcross = across >= -FRAME_REACH && across <= width + FRAME_REACH;
	return isAcross && down >= -FRAME_REACH && down <= height + FRAME_REACH;
}

/** The frontmost of `objects` at a point and those inside it there, from the innermost out. The point is seen as the group holding them is, before it is turned. */
function frontmostAt(objects: readonly DrawnObject[], point: Point): DrawnObject[] {
	for (const object of objects.toReversed()) {
		if (object.hidden) continue;
		const seen = turnPoint(point, centreOf(object), -object.rotation);
		const covers = object.kind === "connector" ? isOnLine : isInFrame;
		const inside = frontmostAt(object.children, seen);
		if (inside.length > 0 || covers(object, seen)) return [...inside, object];
	}
	return [];
}

/** The object of the current slide that a press at a point falls on, from the innermost in a group to the group around them all. Empty where there is none. */
export function objectsAt(point: Point): DrawnObject[] {
	return frontmostAt(currentSlide()?.objects ?? [], point);
}
