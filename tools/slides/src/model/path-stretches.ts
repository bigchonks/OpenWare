import type { OutlinePath, PathPoint } from "./outline-path.ts";

/** A line or curve of a path, from its start through its control points to its end. */
interface Stretch {
	readonly points: readonly PathPoint[];
	/** Whether the pen moves to its start, instead of being there from the stretch before. */
	readonly isFirst: boolean;
}

/** The lines and curves that a path is made of, in order. */
export function pathStretches(path: OutlinePath): Stretch[] {
	const stretches: Stretch[] = [];
	let start: PathPoint = [0, 0];
	let at = start;
	let isFirst = true;
	for (const { command, points } of path) {
		// Closing a path has no points of its own.
		const end = points.at(-1) ?? start;
		if (command === "M") {
			start = end;
			isFirst = true;
		} else {
			stretches.push({ points: [at, ...points.slice(0, -1), end], isFirst });
			isFirst = false;
		}
		at = end;
	}
	return stretches;
}

/** The point a share of the way along a line or a curve from its start through its control points to its end. */
export function pointAlong(points: readonly PathPoint[], share: number): PathPoint {
	const [first = [0, 0], ...others] = points;
	if (others.length === 0) return first;
	const nearer = others.map(([x, y], index): PathPoint => {
		const [fromX, fromY] = points[index] ?? first;
		return [fromX + (x - fromX) * share, fromY + (y - fromY) * share];
	});
	return pointAlong(nearer, share);
}
