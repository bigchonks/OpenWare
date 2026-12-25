import type { DrawnLine, LineArrow } from "./fill.ts";
import { isOpenPath, mapPath, type OutlinePath, type PathPoint, Pen } from "./outline-path.ts";

/** An arrow at an end of a line, filled with what paints the line or drawn as a line itself. */
interface ArrowHead {
	readonly path: OutlinePath;
	readonly isFilled: boolean;
}

/** A kind of arrow, pointing right with its tip or middle at 0, 0, and one unit long and wide. */
interface ArrowShape extends ArrowHead {
	/** How far short of its end the line stops under it, as a share of its length, so that it does not show beside the tip. */
	readonly cover: number;
}

/** A line with its arrows. */
interface ArrowedLine {
	readonly path: OutlinePath;
	readonly heads: readonly ArrowHead[];
}

const SHAPES: ReadonlyMap<string, ArrowShape> = new Map([
	["triangle", { path: polygon([0, 0], [-1, 0.5], [-1, -0.5]), isFilled: true, cover: 0.6 }],
	[
		"stealth",
		{ path: polygon([0, 0], [-1, 0.5], [-0.7, 0], [-1, -0.5]), isFilled: true, cover: 0.6 },
	],
	[
		"diamond",
		{ path: polygon([0.5, 0], [0, 0.5], [-0.5, 0], [0, -0.5]), isFilled: true, cover: 0 },
	],
	["oval", { path: new Pen().ellipse([0, 0], 0.5, 0.5).path(), isFilled: true, cover: 0 }],
	[
		"arrow",
		{
			path: new Pen().move(-1, 0.5).line([0, 0], [-1, -0.5]).path(),
			isFilled: false,
			cover: 0.1,
		},
	],
]);

/** How many times as large as the line is wide an arrow is, by its size. */
const SIZES: Readonly<Record<string, number>> = { sm: 2, med: 3, lg: 5 };
const USUAL_SIZE = 3;

/** The width, in points, that the arrows of thinner lines are sized for, as they could not be seen otherwise. */
const LEAST_WIDTH = 2;

function polygon(...points: readonly PathPoint[]): OutlinePath {
	return new Pen().polygon(points).path();
}

function sideOf(size: string, lineWidth: number): number {
	return (SIZES[size] ?? USUAL_SIZE) * Math.max(lineWidth, LEAST_WIDTH);
}

/** An arrow at the first of some points, pointing there from the next one, and where the line starts under it. */
function arrowAt(points: readonly PathPoint[], arrow: LineArrow, lineWidth: number) {
	const shape = SHAPES.get(arrow.type);
	const [tip, ...others] = points;
	const from = others.find((point) => point[0] !== tip?.[0] || point[1] !== tip[1]);
	if (shape === undefined || tip === undefined || from === undefined) return undefined;
	const [across, down] = [tip[0] - from[0], tip[1] - from[1]];
	const distance = Math.hypot(across, down);
	const [cosine, sine] = [across / distance, down / distance];
	const [long, wide] = [sideOf(arrow.length, lineWidth), sideOf(arrow.width, lineWidth)];
	const place = ([x, y]: PathPoint): PathPoint => [
		tip[0] + x * long * cosine - y * wide * sine,
		tip[1] + x * long * sine + y * wide * cosine,
	];
	const short = Math.min(distance / 2, long * shape.cover);
	const start: PathPoint = [tip[0] - short * cosine, tip[1] - short * sine];
	return { start, head: { path: mapPath(shape.path, place), isFilled: shape.isFilled } };
}

/** An open path as a line with arrows, which stops short under them; a closed one has none. */
export function arrowedLine(
	path: OutlinePath,
	{ width, startArrow, endArrow }: Pick<DrawnLine, "width" | "startArrow" | "endArrow">,
): ArrowedLine {
	if (!isOpenPath(path)) return { path, heads: [] };
	const points = path.flatMap((step) => step.points);
	const first = arrowAt(points, startArrow, width);
	const last = arrowAt(points.toReversed(), endArrow, width);
	let at = -1;
	const moved = mapPath(path, (point) => {
		at += 1;
		if (at === 0) return first?.start ?? point;
		return at === points.length - 1 ? (last?.start ?? point) : point;
	});
	return { path: moved, heads: [first, last].flatMap((each) => each?.head ?? []) };
}
