import { childElements, type XmlElement } from "./xml.ts";

/** Whether an element holds a slide number field, so that it reads otherwise as its slide moves. */
export function showsNumber(element: XmlElement): boolean {
	return childElements(element).some(
		(each) => (each.name === "a:fld" && each.attributes.type === "slidenum") || showsNumber(each),
	);
}
