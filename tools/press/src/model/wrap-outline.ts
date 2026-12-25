import type { Point } from "../shared/turned-point.ts";
import type { Drawing } from "./drawing.ts";
import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { presetOutline } from "./preset-outline.ts";

/** The outline of an object that has no other: its frame. Points are shares of the frame's width and height. */
export const FRAME_OUTLINE: readonly Point[] = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 1, y: 1 },
	{ x: 0, y: 1 },
];

/** How many straight lines stand for a curve. */
const CURVE_LINES = 6;

const SHAPES: ReadonlySet<string> = new Set(["shape", "text-box"]);

/** The points along a cubic curve after its start. */
function curvePoints(from: PathPoint, points: readonly PathPoint[]): PathPoint[] {
	const [first = from, second = from, end = from] = points;
	return Array.from({ length: CURVE_LINES }, (_, index) => {
		const at = (index + 1) / CURVE_LINES;
		const left = 1 - at;
		const along = (axis: 0 | 1) =>
			left ** 3 * from[axis] +
			3 * left ** 2 * at * first[axis] +
			3 * left * at ** 2 * second[axis] +
			at ** 3 * end[axis];
		return [along(0), along(1)] as const;
	});
}

/** The polygons that follow a path, one for each of the parts it moves to. */
function polygonsOf(path: OutlinePath): PathPoint[][] {
	const polygons: PathPoint[][] = [];
	for (const { command, points } of path) {
		const last = polygons.at(-1);
		const from = last?.at(-1);
		if (command === "M") polygons.push([...points]);
		else if (command === "C" && from !== undefined) last?.push(...curvePoints(from, points));
		else last?.push(...points);
	}
	return polygons;
}

/** Twice the area inside a polygon. */
function areaOf(polygon: readonly PathPoint[]): number {
	const sum = polygon.reduce((total, [x, y], at) => {
		const [nextX, nextY] = polygon[(at + 1) % polygon.length] ?? [x, y];
		return total + x * nextY - nextX * y;
	}, 0);
	return Math.abs(sum);
}

/** The outline that text goes round an object along where its file has none: that of a shape's largest part, or the frame. */
export function wrapOutline(
	drawing: Pick<Drawing, "kind" | "geometry" | "adjustments" | "width" | "height">,
): readonly Point[] {
	const { kind, geometry, width, height } = drawing;
	if (!SHAPES.has(kind) || width === 0 || height === 0) return FRAME_OUTLINE;
	const parts = presetOutline({ ...drawing, preset: geometry }).filter(({ isFilled }) => isFilled);
	const [largest] = parts
		.flatMap(({ path }) => polygonsOf(path))
		.sort((one, other) => areaOf(other) - areaOf(one));
	if (largest === undefined || areaOf(largest) === 0) return FRAME_OUTLINE;
	return largest.map(([x, y]) => ({ x: x / width, y: y / height }));
}
