import type { PressIn, PressPlace } from "@openware/tool-sdk/headless";
import type { Change } from "./edit-text.ts";
import type { OpenDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { isCell } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { replaceBlocks, type TableBlock, type TableRow } from "./stories.ts";
import { childElements, element, findChild, withChildren, type XmlElement } from "./xml.ts";

/** Which cell of a table something is in. */
export type CellPlace = Extract<PressIn, { table: number }>;

/** The elements of a table that hold for all its rows. */
const TABLE_SETTINGS = ["w:tblPr", "w:tblGrid"];

/** The cell of the body's own table that a cell is, or is somewhere inside of. */
function outermostCell(where: CellPlace): CellPlace {
	const around = where.in ?? null;
	return isCell(around) ? outermostCell(around) : where;
}

/** A cell's place once the outermost cell around it has another. */
function withOutermost(where: CellPlace, moved: CellPlace): CellPlace {
	const around = where.in ?? null;
	return isCell(around) ? { ...where, in: withOutermost(around, moved) } : moved;
}

/** Whether a row is in one of its table's elements, or is that element. */
function isRowIn({ cells }: TableRow, child: XmlElement): boolean {
	return cells[0]?.story.trail.includes(child) ?? false;
}

/** A row whose cells go on none above it, as it is the first of its table. */
function withoutCellsAbove(row: XmlElement): XmlElement {
	const cells = childElements(row).map((cell) => {
		const properties = findChild(cell, "w:tcPr");
		if (findChild(properties, "w:vMerge") === undefined) return cell;
		const restarted = childElements(properties).map((each) =>
			each.name === "w:vMerge" ? element("w:vMerge", { "w:val": "restart" }) : each,
		);
		return withChildren(
			cell,
			childElements(cell).map((each) =>
				each.name === "w:tcPr" ? withChildren(each, restarted) : each,
			),
		);
	});
	return withChildren(row, cells);
}

/** The two parts of a table split above one of its rows, and how many rows the upper one has. */
function partsOf({ element: whole, rows }: TableBlock, row: TableRow | undefined) {
	const children = childElements(whole);
	const at = children.findIndex((child) => row !== undefined && isRowIn(row, child));
	const split = children[at];
	const above = split === undefined ? 0 : rows.findIndex((each) => isRowIn(each, split));
	if (split === undefined || above === 0) return { upper: [], lower: whole, above: 0 };
	const settings = children.filter(({ name }) => TABLE_SETTINGS.includes(name));
	const first = split.name === "w:tr" ? withoutCellsAbove(split) : split;
	return {
		upper: [withChildren(whole, children.slice(0, at))],
		lower: withChildren(whole, [...settings, first, ...children.slice(at + 1)]),
		above,
	};
}

/**
 * Splits the body's table that a cell is in above the cell's row, with a paragraph of `content`
 * between the parts, or before the table for its first row. The place stays where it is in its cell.
 */
export function splitTable(
	{ pack, body }: OpenDocument,
	place: PressPlace & { readonly in: CellPlace },
	content: readonly XmlElement[],
): Change & { /** The number of the new paragraph. */ readonly paragraph: number } {
	const outer = outermostCell(place.in);
	const table = body.tables[outer.table - 1];
	if (table === undefined) throw new Error("The body has no such table");
	const { upper, lower, above } = partsOf(table, table.rows[outer.row - 1]);
	const parts = [...upper, element("w:p", {}, content), lower];
	const before = body.blocks.slice(0, body.blocks.indexOf(table));
	const moved = { ...outer, table: outer.table + upper.length, row: outer.row - above };
	return {
		pack: withPart(pack, body.part, replaceBlocks(body, new Map([[table.element, parts]]))),
		selection: cursorAt({ ...place, in: withOutermost(place.in, moved) }),
		paragraph: before.filter(({ kind }) => kind === "paragraph").length + 1,
	};
}
