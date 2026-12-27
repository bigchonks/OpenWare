import type { PressTableOptions } from "@openware/tool-sdk/headless";
import { booleanAttribute, element, findChild, type XmlElement } from "./xml.ts";

export type TableOption = keyof PressTableOptions;

/** How a w:tblLook writes an option: in an attribute, and in a bit of its value. */
interface WrittenOption {
	readonly option: TableOption;
	readonly name: string;
	readonly bit: number;
	/** What is written while the option is on: bands are written as switched off. */
	readonly whenOn: boolean;
}

/** Every option, in the order that files write them. */
const WRITTEN: readonly WrittenOption[] = [
	{ option: "headerRow", name: "w:firstRow", bit: 0x20, whenOn: true },
	{ option: "totalRow", name: "w:lastRow", bit: 0x40, whenOn: true },
	{ option: "firstColumn", name: "w:firstColumn", bit: 0x80, whenOn: true },
	{ option: "lastColumn", name: "w:lastColumn", bit: 0x100, whenOn: true },
	{ option: "bandedRows", name: "w:noHBand", bit: 0x200, whenOn: false },
	{ option: "bandedColumns", name: "w:noVBand", bit: 0x400, whenOn: false },
];

/** What a new table shows of its style. */
export const NEW_TABLE_OPTIONS: PressTableOptions = {
	headerRow: true,
	totalRow: false,
	bandedRows: true,
	firstColumn: true,
	lastColumn: false,
	bandedColumns: false,
};

/** Which parts of its style a table shows, as its w:tblLook tells: in attributes, or in the bits of its value. */
export function tableOptions(table: XmlElement): PressTableOptions {
	const look = findChild(table, "w:tblPr/w:tblLook");
	const bits = Number.parseInt(look?.attributes["w:val"] ?? "0", 16) || 0;
	const shown = WRITTEN.map(({ option, name, bit, whenOn }) => {
		const isWritten = booleanAttribute(look, name) ?? (bits & bit) !== 0;
		return [option, isWritten === whenOn] as const;
	});
	return { ...NEW_TABLE_OPTIONS, ...Object.fromEntries(shown) };
}

/** The w:tblLook of a table that shows some parts of its style. */
export function lookElement(options: PressTableOptions): XmlElement {
	const written = WRITTEN.filter(({ option, whenOn }) => options[option] === whenOn);
	const bits = written.reduce((sum, { bit }) => sum + bit, 0);
	const attributes = WRITTEN.map((each) => [each.name, written.includes(each) ? 1 : 0] as const);
	return element("w:tblLook", {
		"w:val": bits.toString(16).toUpperCase().padStart(4, "0"),
		...Object.fromEntries(attributes),
	});
}
