import { FILL_ELEMENTS } from "./fill.ts";
import {
	childElements,
	type OrderedElements,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** What p:spPr may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:xfrm",
	"a:custGeom",
	"a:prstGeom",
	...FILL_ELEMENTS,
	"a:ln",
	"a:effectLst",
	"a:effectDag",
	"a:scene3d",
	"a:sp3d",
	"a:extLst",
];

/** An object's element with elements of its p:spPr put in place of others there. */
function withProperties(
	object: XmlElement,
	change: Pick<OrderedElements, "replaced" | "added">,
): XmlElement {
	const children = childElements(object).map((each) =>
		each.name === "p:spPr" ? withElements(each, { order: ORDER, ...change }) : each,
	);
	return withChildren(object, children);
}

/** A shape's p:sp with `fills` as the fill elements of its p:spPr, and no longer filled with the slide's background. */
function withOwnFills(shape: XmlElement, fills: readonly XmlElement[]): XmlElement {
	const { useBgFill: _, ...attributes } = shape.attributes;
	return withProperties({ ...shape, attributes }, { replaced: FILL_ELEMENTS, added: fills });
}

/** A shape's p:sp filled with a fill element, such as a:solidFill or a:noFill. */
export function withFill(shape: XmlElement, fill: XmlElement): XmlElement {
	return withOwnFills(shape, [fill]);
}

/** A shape's p:sp filled with the slide's background, so without a fill of its own. */
export function withBackgroundFill(shape: XmlElement): XmlElement {
	const { attributes, ...others } = withOwnFills(shape, []);
	return { ...others, attributes: { ...attributes, useBgFill: "1" } };
}

/** An object's element with an a:ln as its outline. */
export function withOutline(object: XmlElement, line: XmlElement): XmlElement {
	return withProperties(object, { replaced: ["a:ln"], added: [line] });
}
