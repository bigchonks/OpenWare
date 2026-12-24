import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { pathStretches, pointAlong } from "./path-stretches.ts";

/** How many straight pieces a curve is drawn with. */
const PIECES = 24;

/** The least distance, in points, between two points that are not the same. */
const NEAR = 0.01;

/** Whether two points are the same but for rounding. */
export function isNear([x, y]: PathPoint, [otherX, otherY]: PathPoint): boolean {
	return Math.hypot(x - otherX, y - otherY) < NEAR;
}

/** The corners of each line that a path draws without lifting the pen, its curves as short straight pieces. */
export function pathCorners(path: OutlinePath): PathPoint[][] {
	const lines: PathPoint[][] = [];
	for (const { points, isFirst } of pathStretches(path)) {
		const count = points.length === 2 ? 1 : PIECES;
		const line = (isFirst ? undefined : lines.at(-1)) ?? [];
		if (line.length === 0) lines.push(line);
		for (let index = 0; index <= count; index++) {
			const point = pointAlong(points, index / count);
			const last = line.at(-1);
			if (last === undefined || !isNear(last, point)) line.push(point);
		}
	}
	return lines;
}
