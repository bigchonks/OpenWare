import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { pathThrough } from "./path-through.ts";
import type { PathKind } from "./shape-gallery.ts";

/** How much of the way between a point's neighbours a curve's control point lies from it, so that the curve passes evenly. */
const REACH = 1 / 6;

function controlPoint([x, y]: PathPoint, from: PathPoint, to: PathPoint): PathPoint {
	return [x + (to[0] - from[0]) * REACH, y + (to[1] - from[1]) * REACH];
}

/** A smooth curve through points, back to the first one if it is closed. */
function curveThrough(points: readonly PathPoint[], isClosed: boolean): OutlinePath {
	const count = points.length;
	const [first = [0, 0]] = points;
	/** The point at an index, counted on past the ends of a closed path. An open one has only its ends there. */
	const pointAt = (index: number): PathPoint => {
		const held = Math.max(0, Math.min(count - 1, index));
		return points[isClosed ? (index + count) % count : held] ?? first;
	};
	const curves = points.slice(isClosed ? 0 : 1).map((_, index) => {
		const [from, to] = [pointAt(index), pointAt(index + 1)];
		const leaving = controlPoint(from, pointAt(index - 1), to);
		const arriving = controlPoint(to, pointAt(index + 2), from);
		return { command: "C" as const, points: [leaving, arriving, to] };
	});
	const close = isClosed ? [{ command: "Z" as const, points: [] }] : [];
	return [{ command: "M", points: [first] }, ...curves, ...close];
}

/** The path that a shape drawn from points has. */
export function drawnPath(
	kind: PathKind,
	points: readonly PathPoint[],
	isClosed: boolean,
): OutlinePath {
	return kind === "curve" ? curveThrough(points, isClosed) : pathThrough(points, isClosed);
}
