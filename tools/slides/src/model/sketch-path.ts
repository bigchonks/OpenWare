import type { OutlinePath, PathPoint } from "./outline-path.ts";
import { pathStretches, pointAlong } from "./path-stretches.ts";

/** How a line is drawn as if by hand. Lengths are points. */
interface Hand {
	/** How far apart the places lie at which the hand strays. */
	readonly spacing: number;
	/** How far it strays at most, across and down. */
	readonly reach: number;
	/** How many times it draws the line. */
	readonly times: number;
}

/** The hand of each sketched style, by the name PowerPoint's extension gives it. */
const HANDS: Readonly<Record<string, Hand>> = {
	lineSketchCurved: { spacing: 48, reach: 3, times: 1 },
	lineSketchFreehand: { spacing: 12, reach: 1.25, times: 1 },
	lineSketchScribble: { spacing: 30, reach: 3, times: 2 },
};

/** A number from -1 to 1 that looks picked at random and is the same for the same values. */
function noise(...values: readonly number[]): number {
	const mixed = values.reduce((sum, value, index) => sum + value * (12.9898 + index * 65.2), 1);
	const wave = Math.sin(mixed) * 43_758.5453;
	return (wave - Math.floor(wave)) * 2 - 1;
}

/** A curve through points, as smooth as its ends allow. */
function curveThrough(points: readonly PathPoint[]): OutlinePath {
	return points.slice(1).map((end, index) => {
		const start = points[index] ?? end;
		const [before, after] = [points[index - 1] ?? start, points[index + 2] ?? end];
		const leaving: PathPoint = [
			start[0] + (end[0] - before[0]) / 6,
			start[1] + (end[1] - before[1]) / 6,
		];
		const arriving: PathPoint = [
			end[0] - (after[0] - start[0]) / 6,
			end[1] - (after[1] - start[1]) / 6,
		];
		return { command: "C", points: [leaving, arriving, end] };
	});
}

/** A line or curve, from its start through its control points to its end, as the hand draws it the time numbered `time`. */
function drawnByHand(
	points: readonly PathPoint[],
	{ spacing, reach }: Hand,
	time: number,
): PathPoint[] {
	const [[startX, startY] = [0, 0], [endX, endY] = [0, 0]] = [points[0], points.at(-1)];
	const count = Math.max(2, Math.ceil(Math.hypot(endX - startX, endY - startY) / spacing));
	return Array.from({ length: count + 1 }, (_, index) => {
		const [x, y] = pointAlong(points, index / count);
		// By its place, so that the lines that meet at a corner still do.
		return [x + noise(x, y, time) * reach, y + noise(y, x, time + 0.5) * reach];
	});
}

/** A path as a sketched style, such as lineSketchFreehand, draws it: the same way each time. A line that is not sketched stays as it is. */
export function sketchPath(path: OutlinePath, style: string): OutlinePath {
	const hand = HANDS[style];
	if (hand === undefined) return path;
	const stretches = pathStretches(path);
	return Array.from({ length: hand.times }, (_, time) => time).flatMap((time) =>
		stretches.flatMap(({ points, isFirst }) => {
			const drawn = drawnByHand(points, hand, time);
			const start = { command: "M", points: drawn.slice(0, 1) } as const;
			return isFirst ? [start, ...curveThrough(drawn)] : curveThrough(drawn);
		}),
	);
}
