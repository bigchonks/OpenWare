import { childElements, element, findChild, type XmlElement } from "./xml.ts";

/** The elements that come after p:txBody in p:sp. */
const AFTER_TEXT: ReadonlySet<string> = new Set(["p:extLst"]);

/** A shape's p:txBody, or an empty one for a shape that has none yet. */
export function textBody(shape: XmlElement): XmlElement {
	const empty = [element("a:bodyPr"), element("a:lstStyle")];
	return findChild(shape, "p:txBody") ?? element("p:txBody", {}, empty);
}

/** A shape with `body` as its text, in place of the text it has, if any. */
export function withTextBody(shape: XmlElement, body: XmlElement): XmlElement {
	const others = childElements(shape).filter((each) => each.name !== "p:txBody");
	const place = others.filter((each) => !AFTER_TEXT.has(each.name)).length;
	return { ...shape, children: others.toSpliced(place, 0, body) };
}
