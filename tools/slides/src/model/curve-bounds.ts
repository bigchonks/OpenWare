import type { PathPoint } from "./outline-path.ts";
import { pointAlong } from "./path-stretches.ts";
import type { Frame } from "./read-transform.ts";

/** The shares of the way along a cubic curve, over 0 and under 1, at which it turns back on an axis with these numbers. */
function turningShares([from = 0, first = 0, second = 0, to = 0]: readonly number[]): number[] {
	// The curve's slope is a·s² + b·s + c, three times over.
	const a = to - 3 * second + 3 * first - from;
	const b = 2 * (second - 2 * first + from);
	const c = first - from;
	const root = Math.sqrt(b * b - 4 * a * c);
	const shares = Math.abs(a) < 1e-9 ? [-c / b] : [(-b + root) / (2 * a), (-b - root) / (2 * a)];
	return shares.filter((share) => share > 0 && share < 1);
}

/** The rectangle that a line or a cubic curve fills, from its start through its control points to its end. */
export function curveBounds(points: readonly PathPoint[]): Frame {
	const isCurve = points.length === 4;
	const shares = isCurve
		? ([0, 1] as const).flatMap((axis) => turningShares(points.map((point) => point[axis])))
		: [];
	const reached = [0, 1, ...shares].map((share) => pointAlong(points, share));
	const [across, down] = [reached.map(([x]) => x), reached.map(([, y]) => y)];
	const [left, top] = [Math.min(...across), Math.min(...down)];
	return { left, top, width: Math.max(...across) - left, height: Math.max(...down) - top };
}
