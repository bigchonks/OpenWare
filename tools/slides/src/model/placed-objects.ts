import type { DrawnObject } from "./objects.ts";
import { type Place, turnedWith } from "./place-on-slide.ts";

/** An object of a slide, and where it lies on it with the turns of the groups holding it. */
export interface PlacedObject {
	readonly object: DrawnObject;
	readonly place: Place;
}

/** The objects of a slide and those in the groups among them, back to front. `groups` are those around `objects`, from the innermost out. */
export function placedObjects(
	objects: readonly DrawnObject[],
	groups: readonly DrawnObject[] = [],
): PlacedObject[] {
	return objects.flatMap((object) => {
		const { left, top, width, height, rotation } = object;
		const place = groups.reduce(turnedWith, { left, top, width, height, rotation });
		return [{ object, place }, ...placedObjects(object.children, [object, ...groups])];
	});
}
