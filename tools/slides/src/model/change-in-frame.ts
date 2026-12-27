import { batch } from "solid-js";
import { changeObjects } from "./change-objects.ts";
import { findObject } from "./object-selection.ts";
import type { DrawnObject } from "./objects.ts";
import type { Place } from "./place-on-slide.ts";
import { resizeObjects } from "./resize-objects.ts";
import type { XmlElement } from "./xml.ts";

/** Gives an object another place on the slide and changes its element, as one change. */
export function changeInFrame(
	object: DrawnObject,
	place: Place,
	change: (source: XmlElement) => XmlElement,
): void {
	batch(() => {
		resizeObjects(new Map([[object, { ...place, flipsH: false, flipsV: false }]]));
		// Asked for anew, as the change before made a new one.
		const resized = findObject(object.name);
		if (resized !== undefined) changeObjects([{ object: resized }], change);
	});
}
