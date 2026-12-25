import { FIELD_PARTS } from "./edit-inline.ts";
import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** The parts of the runs inside elements that make fields, in the order of the text. */
function fieldParts(elements: readonly XmlElement[]): XmlElement[] {
	return elements.flatMap((each) =>
		FIELD_PARTS.has(each.name) ? [each] : fieldParts(childElements(each)),
	);
}

/** The parts of fields that do not both begin and end among some elements. */
function cutParts(elements: readonly XmlElement[]): Set<XmlElement> {
	const cut = new Set<XmlElement>();
	const open: XmlElement[][] = [];
	for (const part of fieldParts(elements)) {
		const kind = part.attributes["w:fldCharType"];
		if (kind === "begin") open.push([]);
		const field = open.at(-1);
		if (field === undefined) cut.add(part);
		else field.push(part);
		if (kind === "end") open.pop();
	}
	for (const part of open.flat()) cut.add(part);
	return cut;
}

function without(parent: XmlElement, parts: ReadonlySet<XmlElement>): XmlElement {
	const kept = childElements(parent).filter((child) => !parts.has(child));
	const isLeaf = childElements(parent).length === 0;
	return isLeaf
		? parent
		: withChildren(
				parent,
				kept.map((child) => without(child, parts)),
			);
}

/** Elements whose fields are whole: of one that begins or ends outside of them, only the text is left. */
export function wholeFields(elements: readonly XmlElement[]): XmlElement[] {
	const cut = cutParts(elements);
	return cut.size === 0 ? [...elements] : elements.map((each) => without(each, cut));
}
