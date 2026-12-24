import { ensurePart } from "./ensure-part.ts";
import type { OpenDocument } from "./open-document.ts";
import { type OfficePackage, readPart, withPart } from "./package.ts";
import { booleanAttribute, childElements, element, withChildren, type XmlElement } from "./xml.ts";

/** The style of a new table, as the state and files name it. */
const NAME = "Table Grid";
const ID = "TableGrid";

const SIDES = ["top", "left", "bottom", "right", "insideH", "insideV"];

/** The id of the style that tables have when they name none. */
function defaultTableStyle(styles: readonly XmlElement[]): string | undefined {
	return styles.find(
		(style) => style.attributes["w:type"] === "table" && booleanAttribute(style, "w:default"),
	)?.attributes["w:styleId"];
}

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

/** An id that no style has yet. */
function freeId(styles: readonly XmlElement[]): string {
	const taken = new Set(styles.map((style) => style.attributes["w:styleId"]));
	let id = ID;
	for (let number = 1; taken.has(id); number += 1) id = `${ID}${number}`;
	return id;
}

/** The id of the Table Grid style, and the document's package, with the style where it had none. */
export function withTableGrid({ pack, main, looks }: OpenDocument): {
	readonly pack: OfficePackage;
	readonly id: string;
} {
	const known = looks.styles.idNamed(NAME);
	if (known !== undefined) return { pack, id: known };
	const { pack: holder, path } = ensurePart(pack, main, "styles");
	const root = readPart(holder, path);
	const styles = childElements(root).filter(({ name }) => name === "w:style");
	const id = freeId(styles);
	const added = withChildren(root, [...root.children, tableGrid(id, defaultTableStyle(styles))]);
	return { pack: withPart(holder, path, added), id };
}
