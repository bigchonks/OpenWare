import type { End } from "./glue.ts";
import type { DrawnFrame } from "./object-frame.ts";
import type { DrawnObject } from "./objects.ts";
import type { Place } from "./place-on-slide.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

/** Where a line or connector starts and ends on the slide. */
export type Ends = Readonly<Record<End, Point>>;

const ORIGIN: Point = { x: 0, y: 0 };

/** Where a line runs from and to in a frame, seen before the frame is turned. */
export function endsInFrame({ left, top, width, height, flipH, flipV }: DrawnFrame): Ends {
	const [right, bottom] = [left + width, top + height];
	return {
		start: { x: flipH ? right : left, y: flipV ? bottom : top },
		end: { x: flipH ? left : right, y: flipV ? top : bottom },
	};
}

/** Where a line that lies at `place` starts and ends. */
export function endsAt(place: Place, { flipH, flipV }: DrawnObject): Ends {
	const { start, end } = endsInFrame({ ...place, flipH, flipV });
	const turned = (point: Point) => turnPoint(point, centreOf(place), place.rotation);
	return { start: turned(start), end: turned(end) };
}

/** The frame that has a line, turned by `rotation` degrees, run from one end to the other. */
export function frameBetween({ start, end }: Ends, rotation: number): DrawnFrame {
	const middle = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 };
	const run = turnPoint({ x: end.x - start.x, y: end.y - start.y }, ORIGIN, -rotation);
	const [width, height] = [Math.abs(run.x), Math.abs(run.y)];
	return {
		left: middle.x - width / 2,
		top: middle.y - height / 2,
		width,
		height,
		flipH: run.x < 0,
		flipV: run.y < 0,
	};
}
