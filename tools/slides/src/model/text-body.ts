import { changeObjects } from "./change-objects.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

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

/** Changes the p:txBody of objects of the current slide, each given in one of `items`, in one change to the presentation, or to `from`, which has parts added that the change needs. */
export function changeBodies<Item extends { readonly object: DrawnObject }>(
	items: readonly Item[],
	change: (body: XmlElement, item: Item) => XmlElement,
	from?: OfficePackage,
): void {
	changeObjects(items, (shape, item) => withTextBody(shape, change(textBody(shape), item)), from);
}

/** A p:txBody with its a:bodyPr changed. */
export function withBodyProperties(
	body: XmlElement,
	change: (properties: XmlElement) => XmlElement,
): XmlElement {
	const others = childElements(body).filter((each) => each.name !== "a:bodyPr");
	const changed = change(findChild(body, "a:bodyPr") ?? element("a:bodyPr"));
	return withChildren(body, [changed, ...others]);
}
