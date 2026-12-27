import type { DrawnObject } from "./objects.ts";
import type { PathPoint } from "./outline-path.ts";
import type { Place } from "./place-on-slide.ts";
import { centreOf, type Point, turnPoint } from "./turn-point.ts";

type Flips = Pick<DrawnObject, "flipH" | "flipV">;

/** Where a point of a shape, from the top-left corner of its frame before it is flipped and turned, lies on the slide. */
export function ontoSlide([x, y]: PathPoint, { flipH, flipV }: Flips, place: Place): Point {
	const flipped = {
		x: place.left + (flipH ? place.width - x : x),
		y: place.top + (flipV ? place.height - y : y),
	};
	return turnPoint(flipped, centreOf(place), place.rotation);
}

/** A point of the slide from the top-left corner of a shape's frame, as the shape is before it is flipped and turned. */
export function intoShape(point: Point, { flipH, flipV }: Flips, place: Place): PathPoint {
	const { x, y } = turnPoint(point, centreOf(place), -place.rotation);
	const [across, down] = [x - place.left, y - place.top];
	return [flipH ? place.width - across : across, flipV ? place.height - down : down];
}
