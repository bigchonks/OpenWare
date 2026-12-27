import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** A format of a theme, such as a fill or an effect, with the colour that a style passes on, `passed`, in place of phClr. */
export function withPassedColour(format: XmlElement, passed: XmlElement): XmlElement {
	if (format.name === "a:schemeClr" && format.attributes.val === "phClr") {
		return withChildren(passed, [...passed.children, ...format.children]);
	}
	return withChildren(
		format,
		childElements(format).map((child) => withPassedColour(child, passed)),
	);
}
