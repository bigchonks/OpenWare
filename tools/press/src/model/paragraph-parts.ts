import { withoutProperties, withProperty } from "./properties.ts";
import { childElements, element, findChild, type XmlElement } from "./xml.ts";

// The parts that a paragraph's element is made of.

export const NO_PROPERTIES = element("w:pPr");

/** What a paragraph's mark tells of the tracked changes that put it there or take it away. */
const MARK_CHANGES = ["w:ins", "w:del", "w:moveFrom", "w:moveTo"];

export function propertiesIn(paragraph: XmlElement): XmlElement {
	return findChild(paragraph, "w:pPr") ?? NO_PROPERTIES;
}

/** A paragraph with other properties and content; one that goes on with another's keeps no id of its own. */
export function paragraphWith(
	attributes: XmlElement["attributes"],
	properties: XmlElement,
	content: readonly XmlElement[],
): XmlElement {
	const own = properties.children.length === 0 ? [] : [properties];
	return { name: "w:p", attributes, children: [...own, ...content] };
}

/** `properties` with the end of a section where `from` has one, and none where it does not. */
export function withSectionOf(properties: XmlElement, from: XmlElement): XmlElement {
	const section = findChild(from, "w:sectPr");
	const without = withoutProperties(properties, "w:sectPr");
	return section === undefined ? without : withProperty(without, section);
}

/** The tracked changes of the mark that ends a paragraph with some properties. */
export function markChanges(properties: XmlElement): XmlElement[] {
	return childElements(findChild(properties, "w:rPr")).filter(({ name }) =>
		MARK_CHANGES.includes(name),
	);
}

/** A paragraph's properties with others in place of the tracked changes of its mark. */
export function withMarkChanges(
	properties: XmlElement,
	changes: readonly XmlElement[],
): XmlElement {
	if (changes.length === 0 && markChanges(properties).length === 0) return properties;
	const own = findChild(properties, "w:rPr") ?? element("w:rPr");
	const mark = changes.reduce(withProperty, withoutProperties(own, ...MARK_CHANGES));
	return mark.children.length === 0
		? withoutProperties(properties, "w:rPr")
		: withProperty(properties, mark);
}

/** The properties of a paragraph that another one was joined to, whose mark ends both. An empty one leaves the other's as they are. */
export function joinedProperties(
	own: XmlElement,
	ending: XmlElement,
	isEmpty: boolean,
): XmlElement {
	const kept = isEmpty ? ending : withSectionOf(own, ending);
	return withMarkChanges(kept, markChanges(ending));
}
