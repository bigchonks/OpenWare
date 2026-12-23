import { FILL_ELEMENTS } from "./fill.ts";
import { childElements, withChildren, withElements, type XmlElement } from "./xml.ts";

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

/** A shape's p:sp with `fills` as the fill elements of its p:spPr, and no longer filled with the slide's background. */
function withOwnFills(shape: XmlElement, fills: readonly XmlElement[]): XmlElement {
	const { useBgFill: _, ...attributes } = shape.attributes;
	const children = childElements(shape).map((each) =>
		each.name === "p:spPr"
			? withElements(each, { order: ORDER, replaced: FILL_ELEMENTS, added: fills })
			: each,
	);
	return withChildren({ ...shape, attributes }, children);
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
