import { type Ends, frameBetween } from "./connector-ends.ts";
import type { DrawnObject } from "./objects.ts";
import { placeOnSlide } from "./place-on-slide.ts";
import { type ResizedPlace, resizeObjects } from "./resize-objects.ts";

/** Where a connector lies once it runs between other ends, turned as it is. */
function placeBetween(connector: DrawnObject, ends: Ends): ResizedPlace {
	const { rotation } = placeOnSlide(connector);
	const { flipH, flipV, ...frame } = frameBetween(ends, rotation);
	return {
		...frame,
		rotation,
		flipsH: flipH !== connector.flipH,
		flipsV: flipV !== connector.flipV,
	};
}

/** Has connectors of the current slide run between other ends, in one change to the presentation. */
export function moveEnds(ends: ReadonlyMap<DrawnObject, Ends>): void {
	const places = [...ends].map(
		([connector, moved]) => [connector, placeBetween(connector, moved)] as const,
	);
	resizeObjects(new Map(places));
}
