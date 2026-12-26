import type { DrawnObject } from "./objects.ts";
import { identityOf } from "./placeholder.ts";
import { type DrawnLink, readLink } from "./read-link.ts";
import { findChild, replaceElement, withElements, type XmlElement } from "./xml.ts";

/** What a p:cNvPr may hold, in the order Office Open XML wants it. */
const ORDER = ["a:hlinkClick", "a:hlinkHover", "a:extLst"];

/** The link of an object itself, and not of its text; null for none. */
export function linkOf({ source }: DrawnObject): DrawnLink | null {
	return readLink(findChild(identityOf(source), "p:cNvPr"));
}

/** An object's element with a link of its own, as its a:hlinkClick, or without one. */
export function withObjectLink(source: XmlElement, link: XmlElement | null): XmlElement {
	const properties = findChild(identityOf(source), "p:cNvPr");
	if (properties === undefined) return source;
	const added = link === null ? [] : [link];
	const replaced = ["a:hlinkClick"];
	const changed = withElements(properties, { order: ORDER, replaced, added });
	return replaceElement(source, properties, changed);
}
