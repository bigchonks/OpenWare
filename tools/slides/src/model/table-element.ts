import type { NewIdentity } from "./add-object.ts";
import { frameElements } from "./object-frame.ts";
import { tableElementOf } from "./table.ts";
import { MEDIUM_STYLE_2 } from "./table-styles.ts";
import { emuOf } from "./units.ts";
import {
	childElements,
	childrenNamed,
	element,
	findChild,
	numberAttribute,
	replaceElement,
	withAttribute,
	withChildren,
	type XmlElement,
} from "./xml.ts";

const TABLE_URI = "http://schemas.openxmlformats.org/drawingml/2006/table";

/** The narrowest that a table's column becomes, in points: its margins, and a little room for text. */
export const NARROWEST_COLUMN = 18;

/** A new table: where it lies, in points, and how high its rows are. */
interface NewTable {
	readonly identity: NewIdentity;
	readonly left: number;
	readonly top: number;
	readonly width: number;
	readonly rowHeight: number;
	readonly columns: number;
	readonly rows: number;
}

/** A new cell, without text. */
export function emptyCell(): XmlElement {
	const paragraph = element("a:p", {}, [element("a:endParaRPr", { lang: "en-US" })]);
	const body = [element("a:bodyPr"), element("a:lstStyle"), paragraph];
	return element("a:tc", {}, [element("a:txBody", {}, body), element("a:tcPr")]);
}

/** The widths of a table's columns, and the heights of its rows, in EMU. */
function lengthsOf(table: XmlElement): { widths: number[]; heights: number[] } {
	const columns = childrenNamed(findChild(table, "a:tblGrid"), "a:gridCol");
	return {
		widths: columns.map((column) => numberAttribute(column, "w", 0)),
		heights: childrenNamed(table, "a:tr").map((row) => numberAttribute(row, "h", 0)),
	};
}

function total(lengths: readonly number[]): number {
	return lengths.reduce((sum, length) => sum + length, 0);
}

/** A graphic frame holding `table` in place of its own, and as large as that. */
export function withTable(frame: XmlElement, table: XmlElement): XmlElement {
	const [own, extent] = [tableElementOf(frame), findChild(frame, "p:xfrm/a:ext")];
	if (own === undefined || extent === undefined) return frame;
	const { widths, heights } = lengthsOf(table);
	const size = element("a:ext", { cx: total(widths), cy: total(heights) });
	return replaceElement(replaceElement(frame, own, table), extent, size);
}

/** A new table's p:graphicFrame, in the style of new tables, with a header row and banded rows. */
export function tableFrame(given: NewTable): XmlElement {
	const { identity, left, top, width, rowHeight, columns, rows } = given;
	const [columnWidth, height] = [emuOf(width / columns), emuOf(rowHeight)];
	const table = element("a:tbl", {}, [
		element("a:tblPr", { firstRow: 1, bandRow: 1 }, [
			element("a:tableStyleId", {}, [MEDIUM_STYLE_2]),
		]),
		element(
			"a:tblGrid",
			{},
			Array.from({ length: columns }, () => element("a:gridCol", { w: columnWidth })),
		),
		// Each cell is an element of its own, as a change replaces the one element it is of.
		...Array.from({ length: rows }, () =>
			element("a:tr", { h: height }, Array.from({ length: columns }, emptyCell)),
		),
	]);
	const locks = element("a:graphicFrameLocks", { noGrp: 1 });
	const frame = element("p:graphicFrame", {}, [
		element("p:nvGraphicFramePr", {}, [
			element("p:cNvPr", { ...identity }),
			element("p:cNvGraphicFramePr", {}, [locks]),
			element("p:nvPr"),
		]),
		element("p:xfrm", {}, frameElements({ left, top, width, height: rowHeight * rows })),
		element("a:graphic", {}, [element("a:graphicData", { uri: TABLE_URI }, [table])]),
	]);
	return withTable(frame, table);
}

/** Lengths in points by the number of a row or column, counting from 1. */
export type LineLengths = ReadonlyMap<number, number>;

/** The element that holds rows or columns, with those that `lengths` names as long as it gives. */
function withLengths(
	parent: XmlElement,
	{ name, attribute }: { name: "a:tr" | "a:gridCol"; attribute: "h" | "w" },
	lengths: LineLengths,
): XmlElement {
	const lines = childrenNamed(parent, name);
	const children = childElements(parent).map((child) => {
		const length = lengths.get(lines.indexOf(child) + 1);
		return length === undefined ? child : withAttribute(child, attribute, String(emuOf(length)));
	});
	return withChildren(parent, children);
}

/** A table's graphic frame with the rows that `heights` names as high as it gives. */
export function withRowHeights(frame: XmlElement, heights: LineLengths): XmlElement {
	const table = tableElementOf(frame);
	if (table === undefined) return frame;
	return withTable(frame, withLengths(table, { name: "a:tr", attribute: "h" }, heights));
}

/** A table's graphic frame with the columns that `widths` names as wide as it gives. */
export function withColumnWidths(frame: XmlElement, widths: LineLengths): XmlElement {
	const table = tableElementOf(frame);
	const grid = findChild(table, "a:tblGrid");
	if (table === undefined || grid === undefined) return frame;
	const changed = withLengths(grid, { name: "a:gridCol", attribute: "w" }, widths);
	return withTable(frame, replaceElement(table, grid, changed));
}

/** A row or column with the attribute that holds its length made `scale` times as long, but no shorter than `least`. One without it stays as it is. */
function scaled(
	part: XmlElement,
	name: "w" | "h",
	{ scale, least }: { scale: number; least: number },
): XmlElement {
	if (part.attributes[name] === undefined) return part;
	const length = Math.max(least, Math.round(numberAttribute(part, name, 0) * scale));
	return withAttribute(part, name, String(length));
}

/** A graphic frame whose size was changed from that of `before`, with its table's columns and rows changed in proportion. Any other element stays as it is. */
export function withTableFilling(frame: XmlElement, before: XmlElement): XmlElement {
	const table = tableElementOf(frame);
	const [from, to] = [before, frame].map((each) => findChild(each, "p:xfrm/a:ext")?.attributes);
	if (table === undefined || (from?.cx === to?.cx && from?.cy === to?.cy)) return frame;
	const { widths, heights } = lengthsOf(table);
	const across = Number(to?.cx) / (total(widths) || 1);
	const down = Number(to?.cy) / (total(heights) || 1);
	const grid = findChild(table, "a:tblGrid");
	const columns = childElements(grid).map((column) =>
		scaled(column, "w", { scale: across, least: emuOf(NARROWEST_COLUMN) }),
	);
	const children = childElements(table).map((child) => {
		if (child === grid) return withChildren(child, columns);
		return child.name === "a:tr" ? scaled(child, "h", { scale: down, least: 0 }) : child;
	});
	return withTable(frame, withChildren(table, children));
}
