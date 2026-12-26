import { OFFICE_RELATIONSHIPS } from "./package.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** The link of some text or of an object, as its a:hlinkClick writes it. */
export interface DrawnLink {
	/** The id of its slide's relationship to where it leads, or empty for one that its action alone tells. */
	readonly relationship: string;
	/** What it does besides opening an address, such as ppaction://hlinksldjump; empty for an address. */
	readonly action: string;
	/** What shows while the pointer is over it in the show, or empty for nothing. */
	readonly screenTip: string;
}

/** The link that run properties, or an object's p:cNvPr, give; null for none. */
export function readLink(holder: XmlElement | undefined): DrawnLink | null {
	const attributes = findChild(holder, "a:hlinkClick")?.attributes;
	if (attributes === undefined) return null;
	return {
		relationship: attributes["r:id"] ?? "",
		action: attributes.action ?? "",
		screenTip: attributes.tooltip ?? "",
	};
}

/** A link as the element that text and objects hold it in. */
export function linkElement({ relationship, action, screenTip }: DrawnLink): XmlElement {
	return element("a:hlinkClick", {
		"xmlns:r": OFFICE_RELATIONSHIPS,
		"r:id": relationship,
		action: action || undefined,
		tooltip: screenTip || undefined,
	});
}

/** What tells the links of a slide that lead to different places apart. */
export function linkKey({ relationship, action }: DrawnLink): string {
	return `${action}#${relationship}`;
}
