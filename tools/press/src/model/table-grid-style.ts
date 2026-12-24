import { ensureStyle } from "./ensure-style.ts";
import type { OpenDocument } from "./open-document.ts";
import type { OfficePackage } from "./package.ts";
import { element, type XmlElement } from "./xml.ts";

/** The style of a new table, as the state and files name it. */
const NAME = "Table Grid";

const SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"];

/** Lines of half a point round every cell, and paragraphs without space between them. */
function tableGrid(id: string, base: string | undefined): XmlElement {
	const line = { "w:val": "single", "w:sz": 4, "w:space": 0, "w:color": "auto" };
	const borders = SIDES.map((side) => element(`w:${side}`, line));
	const spacing = { "w:after": 0, "w:line": 240, "w:lineRule": "auto" };
	return element("w:style", { "w:type": "table", "w:styleId": id }, [
		element("w:name", { "w:val": NAME }),
		...(base === undefined ? [] : [element("w:basedOn", { "w:val": base })]),
		element("w:uiPriority", { "w:val": 39 }),
		element("w:pPr", {}, [element("w:spacing", spacing)]),
		element("w:tblPr", {}, [element("w:tblBorders", {}, borders)]),
	]);
}

/** The id of the Table Grid style, and the document's package, with the style where it had none. */
export function withTableGrid(document: OpenDocument): {
	readonly pack: OfficePackage;
	readonly id: string;
} {
	return ensureStyle(document, { name: NAME, type: "table", write: tableGrid });
}
