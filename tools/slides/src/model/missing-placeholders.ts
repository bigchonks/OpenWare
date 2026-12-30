import { freeId, freeNumber } from "./add-object.ts";
import { emptyPlaceholder } from "./empty-placeholder.ts";
import type { LayoutPlaces } from "./layout-places.ts";
import { chosenShape, type DrawnObject } from "./objects.ts";
import { type Layout, slidePlaces } from "./presentation.ts";
import { childElements, findChild, replaceElement, withChildren, type XmlElement } from "./xml.ts";

/** What a slide holds: its root element with the elements of `objects` in it, and the places these have on its layout. */
interface HeldPlaces {
	readonly objects: readonly DrawnObject[];
	readonly places: LayoutPlaces;
}

/** A slide's root element with an empty placeholder for each of the layout's that `places` leaves free. Each comes after the one before it on the layout, and the first behind the slide's other objects. */
export function withMissingPlaceholders(
	root: XmlElement,
	layout: Layout,
	{ objects, places }: HeldPlaces,
): XmlElement {
	const tree = findChild(root, "p:cSld/p:spTree");
	if (tree === undefined) return root;
	const held = new Map([...places].map(([object, place]) => [place, object.source]));
	const children = childElements(tree);
	const numbers = new Set<number>();
	const ids = new Set<number>();
	let index = children.findIndex(({ name }) => name === "p:grpSpPr") + 1;
	for (const place of slidePlaces(layout)) {
		const holder = held.get(place);
		if (holder !== undefined) {
			index = children.findIndex((child) => chosenShape(child) === holder) + 1;
			continue;
		}
		const id = freeId(tree, ids);
		ids.add(id);
		const number = freeNumber(objects, numbers);
		numbers.add(number);
		children.splice(index, 0, emptyPlaceholder(place.source, { id, number }));
		index += 1;
	}
	return replaceElement(root, tree, withChildren(tree, children));
}
