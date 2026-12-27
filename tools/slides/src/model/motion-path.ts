import type { Point } from "./turn-point.ts";

/** The most points that a path is followed through. A longer one is cut short. */
const MAX_POINTS = 4000;
/** How many straight pieces stand for a curve. */
const CURVE_PIECES = 16;

const TOKEN = /[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?|[MLCZE]/gi;

/** A command of a path with its numbers. */
interface Segment {
	readonly command: string;
	readonly numbers: number[];
}

function segmentsOf(path: string): Segment[] {
	const segments: Segment[] = [];
	for (const [token] of path.matchAll(TOKEN)) {
		if (/^[a-z]$/i.test(token)) segments.push({ command: token, numbers: [] });
		else segments.at(-1)?.numbers.push(Number(token));
	}
	return segments;
}

/** A point of the curve from `start` over two handles to `end`. */
function curvePoint([start, first, second, end]: readonly Point[], share: number): Point {
	const rest = 1 - share;
	const weights = [rest ** 3, 3 * rest ** 2 * share, 3 * rest * share ** 2, share ** 3];
	const points = [start, first, second, end];
	const sum = (axis: "x" | "y") =>
		points.reduce((total, point, index) => total + (point?.[axis] ?? 0) * (weights[index] ?? 0), 0);
	return { x: sum("x"), y: sum("y") };
}

/** The points of each move that a segment makes from `from`: the end of a line, or the handles and end of a curve. */
function movesOf({ command, numbers }: Segment, from: Point): Point[][] {
	const size = command.toUpperCase() === "C" ? 6 : 2;
	const isRelative = command === command.toLowerCase();
	const moves: Point[][] = [];
	let at = from;
	for (let index = 0; index + size <= numbers.length; index += size) {
		const base = isRelative ? at : { x: 0, y: 0 };
		const points = Array.from({ length: size / 2 }, (_, place) => ({
			x: base.x + (numbers[index + place * 2] ?? 0),
			y: base.y + (numbers[index + place * 2 + 1] ?? 0),
		}));
		moves.push(points);
		at = points.at(-1) ?? at;
	}
	return moves;
}

/** The points that a segment goes through after `from`. */
function pointsOf(segment: Segment, from: Point, first: Point): Point[] {
	const command = segment.command.toUpperCase();
	if (command === "E") return [];
	if (command === "Z") return [first];
	let at = from;
	return movesOf(segment, from).flatMap((points) => {
		const start = at;
		at = points.at(-1) ?? at;
		if (points.length === 1) return points;
		return Array.from({ length: CURVE_PIECES }, (_, piece) =>
			curvePoint([start, ...points], (piece + 1) / CURVE_PIECES),
		);
	});
}

/** The points that a motion path goes through, as shares of the slide's width and height from where the object is. */
export function motionPoints(path: string): Point[] {
	const points: Point[] = [];
	for (const segment of segmentsOf(path)) {
		const first = points[0] ?? { x: 0, y: 0 };
		points.push(...pointsOf(segment, points.at(-1) ?? first, first));
		if (points.length >= MAX_POINTS) break;
	}
	return points.slice(0, MAX_POINTS);
}

/** The point at a share of the length of the line through `points`. */
export function pointAlong(points: readonly Point[], share: number): Point {
	const last = points.at(-1) ?? { x: 0, y: 0 };
	const lengths = points.map((point, index) => {
		const before = points[index - 1] ?? point;
		return Math.hypot(point.x - before.x, point.y - before.y);
	});
	let left = lengths.reduce((total, length) => total + length, 0) * share;
	for (const [index, point] of points.entries()) {
		const length = lengths[index] ?? 0;
		const before = points[index - 1] ?? point;
		if (left <= length) {
			const part = length === 0 ? 1 : left / length;
			return {
				x: before.x + (point.x - before.x) * part,
				y: before.y + (point.y - before.y) * part,
			};
		}
		left -= length;
	}
	return last;
}
