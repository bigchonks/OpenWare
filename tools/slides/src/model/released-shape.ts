import { angleUnits } from "./change-transforms.ts";
import { FILL_ELEMENTS } from "./fill.ts";
import { placeOutside } from "./group-frame.ts";
import { frameElements } from "./object-frame.ts";
import { propertiesOf, transformOf } from "./read-transform.ts";
import { childElements, element, findChild, replaceElement, type XmlElement } from "./xml.ts";

/** An object's element with the fill of its group for one that takes it from there. */
function withOwnFill(shape: XmlElement, groupProperties: XmlElement | undefined): XmlElement {
	const taken = findChild(propertiesOf(shape), "a:grpFill");
	if (taken === undefined) return shape;
	const fill = childElements(groupProperties).find(({ name }) => FILL_ELEMENTS.includes(name));
	return replaceElement(shape, taken, fill ?? element("a:noFill"));
}

/** An object's element with the transform that keeps it where it is drawn once its group is gone. */
function withOwnPlace(shape: XmlElement, groupTransform: XmlElement | undefined): XmlElement {
	const transform = transformOf([shape]);
	if (transform === undefined || groupTransform === undefined) return shape;
	const { flipH, flipV, ...place } = placeOutside(groupTransform, transform);
	const attributes = {
		rot: angleUnits(place.rotation) || undefined,
		flipH: flipH ? 1 : undefined,
		flipV: flipV ? 1 : undefined,
	};
	const others = childElements(transform).filter(({ name }) => !["a:off", "a:ext"].includes(name));
	const moved = element(transform.name, attributes, [...frameElements(place), ...others]);
	return replaceElement(shape, transform, moved);
}

/** The element of an object of a group as it is outside of that group: drawn where it was, with the fill it took from the group. */
export function releasedShape(shape: XmlElement, group: XmlElement): XmlElement {
	const filled = withOwnFill(shape, propertiesOf(group));
	return withOwnPlace(filled, transformOf([group]));
}
