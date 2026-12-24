import type { PressTable } from "@openware/tool-sdk/headless";
import { booleanAttribute, findChild, type XmlElement } from "./xml.ts";

/** Which parts of its style a table shows, as its w:tblLook tells: in attributes, or in the bits of its value. */
export function tableOptions(table: XmlElement): PressTable["options"] {
	const look = findChild(table, "w:tblPr/w:tblLook");
	const bits = Number.parseInt(look?.attributes["w:val"] ?? "0", 16) || 0;
	const has = (name: string, bit: number) =>
		booleanAttribute(look, `w:${name}`) ?? (bits & bit) !== 0;
	return {
		headerRow: has("firstRow", 0x20),
		totalRow: has("lastRow", 0x40),
		bandedRows: !has("noHBand", 0x200),
		firstColumn: has("firstColumn", 0x80),
		lastColumn: has("lastColumn", 0x100),
		bandedColumns: !has("noVBand", 0x400),
	};
}
