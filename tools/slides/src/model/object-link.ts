import { objectProperties, PROPERTIES_ORDER, withObjectProperties } from "./object-properties.ts";
import type { DrawnObject } from "./objects.ts";
import { type DrawnLink, readLink } from "./read-link.ts";
import { withElements, type XmlElement } from "./xml.ts";

/** The link of an object itself, and not of its text; null for none. */
export function linkOf({ source }: DrawnObject): DrawnLink | null {
	return readLink(objectProperties(source));
}

/** An object's element with a link of its own, as its a:hlinkClick, or without one. */
export function withObjectLink(source: XmlElement, link: XmlElement | null): XmlElement {
	const added = link === null ? [] : [link];
	return withObjectProperties(source, (properties) =>
		withElements(properties, { order: PROPERTIES_ORDER, replaced: ["a:hlinkClick"], added }),
	);
}
