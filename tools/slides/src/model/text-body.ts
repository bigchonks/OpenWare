import { changeObjects } from "./change-objects.ts";
import type { DrawnObject } from "./objects.ts";
import type { OfficePackage } from "./package.ts";
import {
	childElements,
	element,
	findChild,
	withChildren,
	withElements,
	type XmlElement,
} from "./xml.ts";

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

/** What a:bodyPr may hold, in the order Office Open XML wants it. */
const BODY_ORDER = [
	"a:prstTxWarp",
	"a:noAutofit",
	"a:normAutofit",
	"a:spAutoFit",
	"a:scene3d",
	"a:sp3d",
	"a:flatTx",
	"a:extLst",
];

/** The elements of a:bodyPr that tell how text is fitted to its shape, of which it has one at most. */
const FITS = ["a:noAutofit", "a:normAutofit", "a:spAutoFit"];

/** An a:bodyPr that says all that several do, the closest first. Text that one of them shrinks to fit is to be shrunk anew. */
export function wholeBodyProperties(bodies: readonly XmlElement[]): XmlElement {
	const farthestFirst = bodies.toReversed();
	const attributes = farthestFirst.map((each) => each.attributes);
	const parts = new Map(
		farthestFirst
			.flatMap(childElements)
			.map((each) => [FITS.includes(each.name) ? "fit" : each.name, each] as const),
	);
	const added = [...parts.values()].map((each) =>
		each.name === "a:normAutofit" ? element(each.name) : each,
	);
	const empty = element("a:bodyPr", Object.assign({}, ...attributes));
	return withElements(empty, { order: BODY_ORDER, replaced: [], added });
}

/** How text lies in a shape or a table's cell, as attributes of a:bodyPr, some of which a:tcPr has too. */
type TextAttributes = Readonly<Record<string, string | number | undefined>>;

/** A table's cell with its a:tcPr changed, or with a new one where it has none. */
export function withCellProperties(
	cell: XmlElement,
	change: (properties: XmlElement) => XmlElement,
): XmlElement {
	const properties = findChild(cell, "a:tcPr") ?? element("a:tcPr");
	const others = childElements(cell).filter((each) => each.name !== "a:tcPr");
	const end = others.filter((each) => each.name !== "a:extLst").length;
	return withChildren(cell, others.toSpliced(end, 0, change(properties)));
}

/** A table's cell with its text laid out another way. Attributes given undefined are taken out. */
export function withCellAttributes(cell: XmlElement, given: TextAttributes): XmlElement {
	return withCellProperties(cell, ({ name, attributes, children }) =>
		element(name, { ...attributes, ...given }, children),
	);
}

/** A shape with its a:bodyPr changed. */
function withBodyProperties(
	shape: XmlElement,
	change: (properties: XmlElement) => XmlElement,
): XmlElement {
	const body = textBody(shape);
	const properties = findChild(body, "a:bodyPr") ?? element("a:bodyPr");
	const others = childElements(body).filter((each) => each.name !== "a:bodyPr");
	return withTextBody(shape, withChildren(body, [change(properties), ...others]));
}

/** A shape or a table's cell with its text laid out another way. Attributes given undefined stay as they are. */
export function withTextAttributes(shape: XmlElement, given: TextAttributes): XmlElement {
	const changed = Object.fromEntries(
		Object.entries(given).filter(([, value]) => value !== undefined),
	);
	if (shape.name === "a:tc") return withCellAttributes(shape, changed);
	return withBodyProperties(shape, ({ name, attributes, children }) =>
		element(name, { ...attributes, ...changed }, children),
	);
}

/** A shape with `fit`, such as an a:spAutoFit, telling how its text is fitted to it. */
export function withTextFit(shape: XmlElement, fit: XmlElement): XmlElement {
	return withBodyProperties(shape, (properties) =>
		withElements(properties, { order: BODY_ORDER, replaced: FITS, added: [fit] }),
	);
}
