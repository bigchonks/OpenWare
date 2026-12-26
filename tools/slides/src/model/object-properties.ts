import { identityOf } from "./placeholder.ts";
import { element, findChild, replaceElement, type XmlElement } from "./xml.ts";

/** What a p:cNvPr may hold, in the order Office Open XML wants it. */
export const PROPERTIES_ORDER = ["a:hlinkClick", "a:hlinkHover", "a:extLst"];

/** The p:cNvPr of an object's element, which holds its name, its description and its link. */
export function objectProperties(source: XmlElement): XmlElement | undefined {
	return findChild(identityOf(source), "p:cNvPr");
}

/** An object's element with its p:cNvPr changed. One without any stays as it is. */
export function withObjectProperties(
	source: XmlElement,
	change: (properties: XmlElement) => XmlElement,
): XmlElement {
	const properties = objectProperties(source);
	return properties === undefined ? source : replaceElement(source, properties, change(properties));
}

/** An object's element with an attribute of its p:cNvPr set to `value`, or without it. */
export function withObjectAttribute(
	source: XmlElement,
	attribute: "name" | "hidden" | "descr",
	value: string | undefined,
): XmlElement {
	return withObjectProperties(source, ({ name, attributes, children }) =>
		element(name, { ...attributes, [attribute]: value }, children),
	);
}
