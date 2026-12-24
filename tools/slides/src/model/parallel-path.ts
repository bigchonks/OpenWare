import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { isNear, pathCorners } from "./path-corners.ts";
import { pathThrough } from "./path-through.ts";

/** How far a corner may lie from the path, as a share of the distance the path is moved by. */
const LONGEST_CORNER = 8;

/** The direction to the right of the way from one point to another, one point long. */
function rightOf([x, y]: PathPoint, [toX, toY]: PathPoint): PathPoint {
	const length = Math.hypot(toX - x, toY - y) || 1;
	return [(y - toY) / length, (toX - x) / length];
}

/** The area inside a closed line, below 0 for one that runs anticlockwise. */
function areaInside(corners: readonly PathPoint[]): number {
	return corners.reduce((sum, [x, y], index) => {
		const [nextX, nextY] = corners[(index + 1) % corners.length] ?? [x, y];
		return sum + (x * nextY - nextX * y) / 2;
	}, 0);
}

/** Where a corner lies once the lines that meet there have moved, each to its own right side. */
function movedCorner(
	[x, y]: PathPoint,
	[inX, inY]: PathPoint,
	[outX, outY]: PathPoint,
	distance: number,
): PathPoint {
	const stretch = distance / Math.max(1 + inX * outX + inY * outY, 2 / LONGEST_CORNER);
	return [x + (inX + outX) * stretch, y + (inY + outY) * stretch];
}

/** An open line moved to its right. */
function movedOpen(line: readonly PathPoint[], distance: number): OutlinePath {
	const sides = line.slice(1).map((end, index) => rightOf(line[index] ?? end, end));
	const moved = line.map((corner, index) => {
		const [arriving, leaving] = [sides[index - 1], sides[index]];
		const usual = arriving ?? leaving ?? [0, 0];
		return movedCorner(corner, usual, leaving ?? usual, distance);
	});
	return pathThrough(moved, false);
}

/** A closed line, given without its last corner, moved inward. */
function movedClosed(corners: readonly PathPoint[], distance: number): OutlinePath {
	const inward = areaInside(corners) < 0 ? -distance : distance;
	const sides = corners.map((corner, index) =>
		rightOf(corner, corners[(index + 1) % corners.length] ?? corner),
	);
	const moved = corners.map((corner, index) => {
		const leaving = sides[index] ?? [0, 0];
		return movedCorner(corner, sides.at(index - 1) ?? leaving, leaving, inward);
	});
	return pathThrough(moved, true);
}

function movedLine(line: readonly PathPoint[], distance: number): OutlinePath {
	const [first, last] = [line[0], line.at(-1)];
	if (first === undefined || last === undefined || line.length < 2) return [];
	const isClosed = line.length > 2 && isNear(first, last);
	return isClosed ? movedClosed(line.slice(0, -1), distance) : movedOpen(line, distance);
}

/** A path moved `distance` points inward if it is closed, and to its right as it runs if it is open. */
export function parallelPath(path: OutlinePath, distance: number): OutlinePath {
	if (distance === 0) return path;
	return pathCorners(path).flatMap((line) => movedLine(line, distance));
}
