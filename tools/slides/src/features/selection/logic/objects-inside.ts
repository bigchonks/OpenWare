import { boundsOf } from "../../../shared/bounds-of.ts";

interface Rectangle {
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly height: number;
}

interface Turned extends Rectangle {
	/** Degrees clockwise about the frame's centre. */
	readonly rotation: number;
}

/** The objects that lie wholly inside `area` as they are drawn. */
export function objectsInside<Item extends Turned>(
	objects: readonly Item[],
	area: Rectangle,
): Item[] {
	return objects.filter((object) => {
		const bounds = boundsOf(object);
		const startsInside = bounds.left >= area.left && bounds.top >= area.top;
		const endsAcross = bounds.left + bounds.width <= area.left + area.width;
		return startsInside && endsAcross && bounds.top + bounds.height <= area.top + area.height;
	});
}
