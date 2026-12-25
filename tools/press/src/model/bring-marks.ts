import { bookmarkNamed, freeIds } from "./bookmarks.ts";
import type { OpenDocument } from "./open-document.ts";
import { rebuilt } from "./rebuilt.ts";
import { childElements, type XmlElement } from "./xml.ts";

const START = "w:bookmarkStart";
const END = "w:bookmarkEnd";

/** The elements with a name anywhere in some others, by their w:id. */
function marksNamed(elements: readonly XmlElement[], name: string): Map<string, XmlElement> {
	const inside = elements.flatMap((each): (readonly [string, XmlElement])[] => {
		if (each.name === name) return [[each.attributes["w:id"] ?? "", each]];
		return [...marksNamed(childElements(each), name)];
	});
	return new Map(inside);
}

/** Elements with those of their bookmarks that are whole and whose names the document has not, by ids that are free in it. */
export function bringMarks(document: OpenDocument, elements: readonly XmlElement[]): XmlElement[] {
	const ends = marksNamed(elements, END);
	const kept = [...marksNamed(elements, START)].filter(([id, { attributes }]) => {
		const isTaken = bookmarkNamed(document, attributes["w:name"] ?? "") !== undefined;
		return ends.has(id) && !isTaken;
	});
	const free = freeIds(document, kept.length);
	const ids = new Map(kept.map(([id], at) => [id, String(free[at])]));
	return rebuilt(elements, (each) => {
		if (each.name !== START && each.name !== END) return each;
		const id = ids.get(each.attributes["w:id"] ?? "");
		return id === undefined ? [] : { ...each, attributes: { ...each.attributes, "w:id": id } };
	});
}
