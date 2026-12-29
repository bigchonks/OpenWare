import { fillElement, fillFormat } from "./fill.ts";
import { rebuilt } from "./rebuilt.ts";
import type { Theme } from "./theme.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The fill of an object that shows what is behind it. */
export const CLEAR_FILL = element("a:noFill");

/** What stands before the fill in the properties of an object. */
export const GEOMETRY = ["a:xfrm", "a:custGeom", "a:prstGeom"];

/** The element that tells how an object looks: its own properties. */
export function lookOf(graphic: XmlElement): XmlElement | undefined {
	return childElements(graphic).find(({ name }) => name === "wps:spPr" || name === "pic:spPr");
}

/** A format of the theme in the colour that a shape style's reference to it passes on. */
export function inPassedColour(format: XmlElement, reference: XmlElement | undefined): XmlElement {
	const [passed = element("a:srgbClr", { val: "000000" })] = childElements(reference);
	const [coloured = format] = rebuilt([format], (each) => {
		const isPassed = each.name === "a:schemeClr" && each.attributes.val === "phClr";
		return isPassed ? withChildren(passed, [...passed.children, ...each.children]) : each;
	});
	return coloured;
}

/** The fill that an object shows. What its group fills shows none of its own. */
export function shownFill(graphic: XmlElement, theme: Theme): XmlElement | undefined {
	const own = fillElement(lookOf(graphic));
	if (own !== undefined) return own.name === "a:grpFill" ? undefined : own;
	if (graphic.name === "pic:pic") return undefined;
	const reference = findChild(graphic, "wps:style/a:fillRef");
	const format = fillFormat(theme, reference);
	return format === undefined ? CLEAR_FILL : inPassedColour(format, reference);
}
