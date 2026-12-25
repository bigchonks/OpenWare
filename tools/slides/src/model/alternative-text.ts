import { identityOf } from "./placeholder.ts";
import { booleanAttribute, childElements, findChild, type XmlElement } from "./xml.ts";

/** The alternative text of a shape, empty when it has none. */
export function alternativeText(shape: XmlElement): string {
	return findChild(identityOf(shape), "p:cNvPr")?.attributes.descr?.trim() ?? "";
}

/** Whether a shape is marked as decorative, so that assistive technologies leave it out. */
export function isDecorative(shape: XmlElement): boolean {
	const extensions = childElements(findChild(identityOf(shape), "p:cNvPr/a:extLst"));
	const marks = extensions
		.flatMap(childElements)
		.filter(({ name }) => name.endsWith(":decorative"));
	return marks.some((mark) => booleanAttribute(mark, "val") === true);
}
