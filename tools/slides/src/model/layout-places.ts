import type { DrawnObject } from "./objects.ts";
import { isFooter, isTitle, layoutPlaceholder, placeholderOf } from "./placeholder.ts";
import type { Layout } from "./presentation.ts";

/** The layout's placeholder that each of a slide's placeholders takes the place of. */
export type LayoutPlaces = ReadonlyMap<DrawnObject, DrawnObject>;

/** The placeholders that hold text of a body, whose text any of the others can take. */
const BODIES: ReadonlySet<string> = new Set(["subTitle", "body", "obj"]);

function isOfType(object: DrawnObject, test: typeof isTitle | typeof isFooter): boolean {
	const placeholder = placeholderOf(object.source);
	return placeholder !== null && test(placeholder);
}

function isSameKind(object: DrawnObject, place: DrawnObject): boolean {
	const areTitles = isOfType(object, isTitle) && isOfType(place, isTitle);
	return areTitles || object.placeholder === place.placeholder;
}

/** Whether a layout's placeholder can hold what a slide's placeholder of another kind does. */
function canHold(object: DrawnObject, place: DrawnObject): boolean {
	if (isOfType(object, isTitle) || isOfType(object, isFooter)) return false;
	if (place.placeholder === "obj") return true;
	if (place.placeholder === "pic") return object.kind === "picture";
	const holdsText = object.text !== null && BODIES.has(object.placeholder ?? "");
	return holdsText && BODIES.has(place.placeholder ?? "");
}

/** The places that a slide's placeholders have on the layout it follows. No two have the same one. */
export function placesNow(objects: readonly DrawnObject[], layout: Layout): LayoutPlaces {
	const places = new Map<DrawnObject, DrawnObject>();
	const free = new Map(layout.objects.map((place) => [place.source, place]));
	for (const object of objects) {
		const placeholder = placeholderOf(object.source);
		if (placeholder === null) continue;
		const followed = layoutPlaceholder(layout.root, placeholder);
		const place = followed === undefined ? undefined : free.get(followed);
		if (place === undefined) continue;
		places.set(object, place);
		free.delete(place.source);
	}
	return places;
}

/** The places that placeholders get on another layout: each the first free one of its kind, or else the first that can hold what it does. */
export function placesOn(objects: readonly DrawnObject[], layout: Layout): LayoutPlaces {
	const places = new Map<DrawnObject, DrawnObject>();
	const free = new Set(layout.objects.filter(({ placeholder }) => placeholder !== null));
	for (const fits of [isSameKind, canHold]) {
		for (const object of objects.filter((each) => !places.has(each))) {
			const place = [...free].find((each) => fits(object, each));
			if (place === undefined) continue;
			places.set(object, place);
			free.delete(place);
		}
	}
	return places;
}
