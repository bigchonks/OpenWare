import { changeObjects } from "./change-objects.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** The elements that come after the text in p:sp and a:tc. */
const AFTER_TEXT: ReadonlySet<string> = new Set(["p:extLst", "a:tcPr", "a:extLst"]);

/** What the element that holds the text of a shape, or of a table's cell, is called. */
function bodyName(shape: XmlElement): string {
	return shape.name === "a:tc" ? "a:txBody" : "p:txBody";
}

/** The p:txBody of a shape or the a:txBody of a table's cell, or undefined for one that has none yet. */
export function ownTextBody(shape: XmlElement): XmlElement | undefined {
	return findChild(shape, bodyName(shape));
}

/** A shape's p:txBody or a cell's a:txBody, or an empty one for one that has none yet. */
export function textBody(shape: XmlElement): XmlElement {
	const empty = [element("a:bodyPr"), element("a:lstStyle")];
	return ownTextBody(shape) ?? element(bodyName(shape), {}, empty);
}

/** A shape with `body` as its text, in place of the text it has, if any. */
export function withTextBody(shape: XmlElement, body: XmlElement): XmlElement {
	const others = childElements(shape).filter((each) => each.name !== bodyName(shape));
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

/** Where text sits in a shape or a table's cell, as a:bodyPr and a:tcPr write it. */
interface TextPlace {
	readonly anchor: string;
	readonly anchorCtr: number;
}

/** A table's cell with its text put in another place. */
function withCellPlace(cell: XmlElement, place: TextPlace): XmlElement {
	const { attributes, children } = findChild(cell, "a:tcPr") ?? element("a:tcPr");
	const others = childElements(cell).filter((each) => each.name !== "a:tcPr");
	const end = others.filter((each) => each.name !== "a:extLst").length;
	const properties = element("a:tcPr", { ...attributes, ...place }, children);
	return withChildren(cell, others.toSpliced(end, 0, properties));
}

/** A shape or a table's cell with its text put in another place. */
export function withTextPlace(shape: XmlElement, place: TextPlace): XmlElement {
	if (shape.name === "a:tc") return withCellPlace(shape, place);
	const body = textBody(shape);
	const { attributes, children } = findChild(body, "a:bodyPr") ?? element("a:bodyPr");
	const others = childElements(body).filter((each) => each.name !== "a:bodyPr");
	const properties = element("a:bodyPr", { ...attributes, ...place }, children);
	return withTextBody(shape, withChildren(body, [properties, ...others]));
}
