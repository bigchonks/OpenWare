import { FILL_ELEMENTS } from "./fill.ts";
import {
	childElements,
	element,
	findChild,
	type OrderedElements,
	replaceElement,
	withAttribute,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The elements of a p:spPr that draw an object in three dimensions. */
const DEPTH_ELEMENTS = ["a:scene3d", "a:sp3d"];

/** The elements of a p:spPr that give an object's shape. */
const GEOMETRIES = ["a:custGeom", "a:prstGeom"];

/** The elements of a p:spPr that give an object effects such as shadows. */
const EFFECT_ELEMENTS = ["a:effectLst", "a:effectDag"];

/** The elements of a p:spPr that say how an object looks: its fill, outline and effects. */
const LOOK_ELEMENTS = [...FILL_ELEMENTS, "a:ln", ...EFFECT_ELEMENTS, ...DEPTH_ELEMENTS];

/** What p:spPr may hold, in the order Office Open XML wants it. */
const ORDER = ["a:xfrm", ...GEOMETRIES, ...LOOK_ELEMENTS, "a:extLst"];

/** What p:sp may hold, in that order. */
const SHAPE_ORDER = ["p:nvSpPr", "p:spPr", "p:style", "p:txBody", "p:extLst"];

/** The elements that say how an object is drawn: a group's, and any other's. */
const PROPERTIES: readonly string[] = ["p:spPr", "p:grpSpPr"];

/** An object's element with elements of its p:spPr, or a group's p:grpSpPr, put in place of others there. */
function withProperties(
	object: XmlElement,
	change: Pick<OrderedElements, "replaced" | "added">,
): XmlElement {
	const children = childElements(object).map((each) =>
		PROPERTIES.includes(each.name) ? withElements(each, { order: ORDER, ...change }) : each,
	);
	return withChildren(object, children);
}

/** A shape's p:sp with `fills` in place of the elements of its p:spPr named in `replaced`, and no longer filled with the slide's background. */
function withOwnFills(
	shape: XmlElement,
	fills: readonly XmlElement[],
	replaced: readonly string[] = FILL_ELEMENTS,
): XmlElement {
	const { useBgFill: _, ...attributes } = shape.attributes;
	return withProperties({ ...shape, attributes }, { replaced, added: fills });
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

/** Those among what a p:spPr holds that say how an object looks: its fill, outline and effects. */
export function lookElements(properties: XmlElement | undefined): XmlElement[] {
	return childElements(properties).filter(({ name }) => LOOK_ELEMENTS.includes(name));
}

/** An object's element that looks as the elements given of a p:spPr say, in place of its own. Its place, size and shape stay. */
export function withLookElements(object: XmlElement, look: readonly XmlElement[]): XmlElement {
	return withProperties(object, { replaced: LOOK_ELEMENTS, added: look });
}

/** An object's element with an a:ln as its outline. */
export function withOutline(object: XmlElement, line: XmlElement): XmlElement {
	return withProperties(object, { replaced: ["a:ln"], added: [line] });
}

/** An object's element with an a:effectLst as its effects, in place of those of its style. */
export function withEffects(object: XmlElement, effects: XmlElement): XmlElement {
	return withProperties(object, { replaced: EFFECT_ELEMENTS, added: [effects] });
}

/** An object's element with an a:scene3d and an a:sp3d as what draws it in three dimensions, or without those left out. */
export function withDepthElements(object: XmlElement, added: readonly XmlElement[]): XmlElement {
	return withProperties(object, { replaced: DEPTH_ELEMENTS, added });
}

/** An object's element with an a:prstGeom or an a:custGeom as its shape, in place of its own. */
export function withGeometry(object: XmlElement, geometry: XmlElement): XmlElement {
	return withProperties(object, { replaced: GEOMETRIES, added: [geometry] });
}

/** An object's element in a preset shape, such as ellipse, in place of its own. An adjustment not given is as usual for the shape. */
export function withPresetShape(
	object: XmlElement,
	preset: string,
	adjustments: Readonly<Record<string, number>> = {},
): XmlElement {
	const values = Object.entries(adjustments).map(([name, value]) =>
		element("a:gd", { name, fmla: `val ${value}` }),
	);
	const outline = element("a:prstGeom", { prst: preset }, [element("a:avLst", {}, values)]);
	return withGeometry(object, outline);
}

/** The elements of a p:spPr that give an object effects or draw it in three dimensions. */
const EFFECTS_AND_DEPTH = [...EFFECT_ELEMENTS, ...DEPTH_ELEMENTS];

/** Those among what a p:spPr holds that give effects or depth. */
export function effectsAndDepthIn(properties: XmlElement | undefined): XmlElement[] {
	return childElements(properties).filter(({ name }) => EFFECTS_AND_DEPTH.includes(name));
}

/** An object's element with the effects and the depth of another p:spPr, `look`, in place of its own. */
export function withEffectsAndDepth(object: XmlElement, look: XmlElement): XmlElement {
	return withProperties(object, { replaced: EFFECTS_AND_DEPTH, added: effectsAndDepthIn(look) });
}

/** An object's element whose style gives it none of the theme's effects. */
export function withoutThemeEffects(object: XmlElement): XmlElement {
	const reference = findChild(object, "p:style/a:effectRef");
	if (reference === undefined) return object;
	return replaceElement(object, reference, withAttribute(reference, "idx", "0"));
}

/** An object's element with the shape, the outline, the effects and the depth of another p:spPr, `look`, in place of its own. */
export function withLook(object: XmlElement, look: XmlElement): XmlElement {
	const replaced = [...GEOMETRIES, "a:ln", ...EFFECTS_AND_DEPTH];
	return withProperties(object, { replaced, added: childElements(look) });
}

/** A shape's p:sp that looks as the p:style given says, without a fill, outline or effects of its own. */
export function withStyle(shape: XmlElement, style: XmlElement): XmlElement {
	const plain = withOwnFills(shape, [], LOOK_ELEMENTS);
	return withElements(plain, { order: SHAPE_ORDER, replaced: ["p:style"], added: [style] });
}
