import type { LineArrow } from "./line.ts";
import { arrowSide } from "./line-arrow.ts";
import { joined, type Matrix, moved, scaled, turned } from "./matrix.ts";
import { isOpenPath, type OutlinePath, type PathPoint, Pen } from "./outline-path.ts";

/** What an arrow looks like pointing right in a square of `ARROW_SQUARE` units. */
interface ArrowHead {
	readonly path: OutlinePath;
	/** How far right in the square the line ends. */
	readonly end: number;
	/** Whether it is stroked instead of filled. */
	readonly isOpen?: boolean;
}

export const ARROW_SQUARE = 10;

/** How wide the lines of an open arrow are, in units of its square. */
export const ARROW_STROKE = 2;

export const ARROW_HEADS: Readonly<Record<string, ArrowHead>> = {
	triangle: {
		path: new Pen()
			.polygon([
				[0, 0],
				[10, 5],
				[0, 10],
			])
			.path(),
		end: 10,
	},
	stealth: {
		path: new Pen()
			.polygon([
				[0, 0],
				[10, 5],
				[0, 10],
				[3, 5],
			])
			.path(),
		end: 10,
	},
	diamond: {
		path: new Pen()
			.polygon([
				[0, 5],
				[5, 0],
				[10, 5],
				[5, 10],
			])
			.path(),
		end: 5,
	},
	oval: { path: new Pen().ellipse([5, 5], 5, 5).path(), end: 5 },
	arrow: { path: new Pen().move(1, 1).line([9, 5], [1, 9]).path(), end: 9, isOpen: true },
};

/** A line's width and what its ends show. */
interface ArrowedLine {
	readonly kind: string;
	readonly width: number;
	readonly startArrow: LineArrow;
	readonly endArrow: LineArrow;
}

/** An arrow and the end of the line it is at. */
export interface LineArrowEnd {
	readonly end: "start" | "end";
	readonly arrow: LineArrow;
}

/** The arrows that a line shows. */
export function arrowsOf({ kind, startArrow, endArrow }: ArrowedLine): LineArrowEnd[] {
	const ends: LineArrowEnd[] = [
		{ end: "start", arrow: startArrow },
		{ end: "end", arrow: endArrow },
	];
	return ends.filter(({ arrow }) => kind !== "none" && arrow.type !== "none");
}

/** An arrow where a path draws it. */
interface PlacedArrow {
	readonly head: ArrowHead;
	/** Takes the arrow's square to its place. */
	readonly matrix: Matrix;
}

/** The arrow at the first of `points`, pointing away from the others. */
function placedAt(points: readonly PathPoint[], arrow: LineArrow, width: number): PlacedArrow[] {
	const head = ARROW_HEADS[arrow.type];
	const [tip] = points;
	if (head === undefined || tip === undefined) return [];
	const [x, y] = tip;
	const [fromX, fromY] = points.find((point) => point[0] !== x || point[1] !== y) ?? tip;
	const degrees = (Math.atan2(y - fromY, x - fromX) * 180) / Math.PI;
	const size = scaled(
		arrowSide(arrow.length, width) / ARROW_SQUARE,
		arrowSide(arrow.width, width) / ARROW_SQUARE,
	);
	const sized = joined(moved(-head.end, -ARROW_SQUARE / 2), size);
	return [{ head, matrix: joined(joined(sized, turned(degrees)), moved(x, y)) }];
}

/** The arrows at the ends of a path that a line follows. A closed one has no ends. */
export function placedArrows(path: OutlinePath, line: ArrowedLine): PlacedArrow[] {
	if (!isOpenPath(path)) return [];
	const points = path.flatMap((step) => step.points);
	return arrowsOf(line).flatMap(({ end, arrow }) =>
		placedAt(end === "start" ? points : points.toReversed(), arrow, line.width),
	);
}
