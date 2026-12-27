import { groupsAround } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import { centreOf, turnPoint, withinTurn } from "./turn-point.ts";

/** Where an object lies on the slide: its frame before it is turned about its centre, and that turn. */
export type Place = Pick<DrawnObject, "left" | "top" | "width" | "height" | "rotation">;

/** A place inside a group, as the slide sees it once the group is turned. */
export function turnedWith(place: Place, group: Place): Place {
	const { x, y } = turnPoint(centreOf(place), centreOf(group), group.rotation);
	return {
		...place,
		left: x - place.width / 2,
		top: y - place.height / 2,
		rotation: withinTurn(place.rotation + group.rotation),
	};
}

/** Where a frame lies that was made from the parts of one turned about its own centre, so that what it shows stays where it was. */
export function turnedFrame(frame: Place, before: Place): Place {
	const centre = turnPoint(centreOf(frame), centreOf(before), before.rotation);
	return { ...frame, left: centre.x - frame.width / 2, top: centre.y - frame.height / 2 };
}

/** Where an object of the current slide lies on it, with the turns of the groups holding it. */
export function placeOnSlide(object: DrawnObject): Place {
	const { left, top, width, height, rotation } = object;
	return groupsAround(object.name).reduce(turnedWith, { left, top, width, height, rotation });
}
