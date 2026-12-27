import type { Line } from "./cut-rectangle.ts";
import type { Point } from "./polygon-path.ts";

/** The line that crosses the whole slide in the direction (`x`, `y`) as `share` goes from 0 to 1. */
export function crossingLine(
	{ width, height }: { readonly width: number; readonly height: number },
	[x, y]: Point,
	share: number,
): Line {
	const length = Math.hypot(x, y) || 1;
	const normal: Point = [x / length, y / length];
	const ends = [0, normal[0] * width, normal[1] * height, normal[0] * width + normal[1] * height];
	const first = Math.min(...ends);
	return { normal, distance: first + (Math.max(...ends) - first) * share };
}
