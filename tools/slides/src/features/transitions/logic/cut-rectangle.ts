import type { Point } from "./polygon-path.ts";

/** A straight line across a slide: the points whose distance along `normal`, which is one long, is `distance`. */
export interface Line {
	readonly normal: Point;
	readonly distance: number;
}

/** The corners of the part of a rectangle that lies on one side of a line: before it, or beyond it. */
export function cutRectangle(
	[width, height]: Point,
	{ normal, distance }: Line,
	side: "before" | "beyond",
): Point[] {
	const corners: readonly Point[] = [
		[0, 0],
		[width, 0],
		[width, height],
		[0, height],
	];
	const sign = side === "before" ? 1 : -1;
	const depthOf = ([x, y]: Point) => sign * (distance - x * normal[0] - y * normal[1]);
	return corners.flatMap((corner, index) => {
		const next = corners[(index + 1) % corners.length] ?? corner;
		const [depth, nextDepth] = [depthOf(corner), depthOf(next)];
		const kept: Point[] = depth >= 0 ? [corner] : [];
		if (depth * nextDepth >= 0) return kept;
		const share = depth / (depth - nextDepth);
		const crossing: Point = [
			corner[0] + (next[0] - corner[0]) * share,
			corner[1] + (next[1] - corner[1]) * share,
		];
		return [...kept, crossing];
	});
}
