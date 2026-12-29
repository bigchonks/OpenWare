import { layered, propertiesOf, withProperty } from "./properties.ts";
import { element, withChildren, type XmlElement } from "./xml.ts";

/** What a style sets itself: its w:pPr and its w:rPr. */
export interface StyleFormat {
	readonly paragraph: XmlElement;
	readonly text: XmlElement;
}

export const NO_FORMAT: StyleFormat = { paragraph: element("w:pPr"), text: element("w:rPr") };

/** An element that holds properties with those of others over its own, the last ones strongest. */
function merged(holder: XmlElement, ...others: readonly XmlElement[]): XmlElement {
	const together = layered(...[holder, ...others].map(propertiesOf)).values();
	return [...together].reduce(withProperty, withChildren(holder, []));
}

/** What a style sets with other formatting over it. */
export function mergedFormat(format: StyleFormat, ...others: readonly StyleFormat[]): StyleFormat {
	return {
		paragraph: merged(format.paragraph, ...others.map(({ paragraph }) => paragraph)),
		text: merged(format.text, ...others.map(({ text }) => text)),
	};
}
