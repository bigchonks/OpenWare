import type { SlidesTableStyleOptions } from "@openware/tool-sdk/headless";
import { optionalFlag } from "../../model/arguments.ts";
import { changeObjects } from "../../model/change-objects.ts";
import type { Arguments, Command, Commands } from "../../model/command.ts";
import { selectedTables } from "../../model/object-selection.ts";
import { tableElementOf } from "../../model/table.ts";
import {
	childrenNamed,
	element,
	replaceElement,
	withAttribute,
	withElements,
	type XmlElement,
} from "../../model/xml.ts";

/** A part of tables that their style can draw apart. */
interface StyleOption {
	readonly name:
		| "header-row"
		| "total-row"
		| "banded-rows"
		| "first-column"
		| "last-column"
		| "banded-columns";
	/** What tells of it in a table that was read. */
	readonly option: keyof SlidesTableStyleOptions;
	/** The attribute of a:tblPr that holds it. */
	readonly attribute: string;
}

/** The parts in the order of Table > Style Options. */
export const STYLE_OPTIONS: readonly StyleOption[] = [
	{ name: "header-row", option: "headerRow", attribute: "firstRow" },
	{ name: "total-row", option: "totalRow", attribute: "lastRow" },
	{ name: "banded-rows", option: "bandedRows", attribute: "bandRow" },
	{ name: "first-column", option: "firstColumn", attribute: "firstCol" },
	{ name: "last-column", option: "lastColumn", attribute: "lastCol" },
	{ name: "banded-columns", option: "bandedColumns", attribute: "bandCol" },
];

/** What an a:tbl may hold, in the order Office Open XML wants it. */
const ORDER = ["a:tblPr", "a:tblGrid", "a:tr"];

/** A table's graphic frame with an attribute of its a:tblPr on or off. */
function withOption(frame: XmlElement, attribute: string, on: boolean): XmlElement {
	const table = tableElementOf(frame);
	if (table === undefined) return frame;
	const [properties = element("a:tblPr")] = childrenNamed(table, "a:tblPr");
	const added = [withAttribute(properties, attribute, on ? "1" : "0")];
	const changed = withElements(table, { order: ORDER, replaced: ["a:tblPr"], added });
	return replaceElement(frame, table, changed);
}

/** Whether the style of each selected table draws a part of it apart. */
export function hasOption({ option }: StyleOption): boolean {
	const tables = selectedTables();
	return tables.length > 0 && tables.every(({ table }) => table?.options[option]);
}

function setOption(given: StyleOption, args: Arguments): void {
	const on = optionalFlag(args, "on") ?? !hasOption(given);
	const changed = selectedTables().filter(({ table }) => table?.options[given.option] !== on);
	changeObjects(
		changed.map((object) => ({ object })),
		(source) => withOption(source, given.attribute, on),
	);
}

function setting(option: StyleOption): Command {
	return {
		run: (args) => setOption(option, args),
		disabled: () => selectedTables().length === 0,
	};
}

export const commands: Commands = Object.fromEntries(
	STYLE_OPTIONS.map((option) => [`table.${option.name}`, setting(option)]),
);
