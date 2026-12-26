import { objectProperties, PROPERTIES_ORDER, withObjectProperties } from "./object-properties.ts";
import {
	booleanAttribute,
	childElements,
	childrenNamed,
	element,
	findChild,
	withElements,
	type XmlElement,
} from "./xml.ts";

/** The extension of p:cNvPr that marks an object as decorative. */
const EXTENSION = "{C183D7F6-B498-43B3-948B-1728B52AA6E4}";
const NAMESPACE = "http://schemas.microsoft.com/office/drawing/2017/decorative";

/** The alternative text of a shape as it was typed, empty when it has none. */
export function alternativeText(shape: XmlElement): string {
	return objectProperties(shape)?.attributes.descr ?? "";
}

/** The extensions of a p:cNvPr. */
function extensionsOf(properties: XmlElement | undefined): XmlElement[] {
	return childrenNamed(findChild(properties, "a:extLst"), "a:ext");
}

/** The marks in an extension that tell whether a shape is decorative. */
function marksIn(extension: XmlElement): XmlElement[] {
	return childElements(extension).filter(({ name }) => name.endsWith(":decorative"));
}

/** Whether a shape is marked as decorative, so that assistive technologies leave it out. */
export function isDecorative(shape: XmlElement): boolean {
	const marks = extensionsOf(objectProperties(shape)).flatMap(marksIn);
	return marks.some((mark) => booleanAttribute(mark, "val") === true);
}

/** A shape's element marked as decorative, or without the mark. Its alternative text stays. */
export function withDecorative(shape: XmlElement, decorative: boolean): XmlElement {
	const mark = element("adec:decorative", { "xmlns:adec": NAMESPACE, val: 1 });
	const own = decorative ? [element("a:ext", { uri: EXTENSION }, [mark])] : [];
	return withObjectProperties(shape, (properties) => {
		const others = extensionsOf(properties).filter((each) => marksIn(each).length === 0);
		const extensions = [...others, ...own];
		const added = extensions.length === 0 ? [] : [element("a:extLst", {}, extensions)];
		return withElements(properties, { order: PROPERTIES_ORDER, replaced: ["a:extLst"], added });
	});
}
