import type { PressPlace } from "@openware/tool-sdk/headless";
import { type Change, replaceRange } from "./edit-text.ts";
import { type OpenDocument, openDocument } from "./open-document.ts";
import { withPart } from "./package.ts";
import { paragraphIn, storyAt } from "./places.ts";
import { cursorAt } from "./selection.ts";
import { replaceBlocks } from "./stories.ts";
import { withTableGrid } from "./table-grid-style.ts";
import { type AutoFit, widthElement } from "./table-widths.ts";
import { twipsOf } from "./units.ts";
import { element, type XmlElement } from "./xml.ts";

/** A table to insert. */
export interface NewTable {
	readonly columns: number;
	readonly rows: number;
	readonly autofit: AutoFit;
	/** The width of each column in points, or auto for an equal share of `room`. */
	readonly columnWidth: number | "auto";
	/** The width between the margins, or that of the cell it goes in. */
	readonly room: number;
}

/** The parts of the style a new table shows: its header row, first column and banded rows. */
const LOOK = {
	"w:val": "04A0",
	"w:firstRow": 1,
	"w:lastRow": 0,
	"w:firstColumn": 1,
	"w:lastColumn": 0,
	"w:noHBand": 0,
	"w:noVBand": 1,
};

/** The columns' widths in twentieths of a point, which add up to the width that they share. */
function columnWidths({ columns, columnWidth, room }: NewTable): number[] {
	const edge = (count: number) =>
		columnWidth === "auto" ? twipsOf((room * count) / columns) : twipsOf(columnWidth) * count;
	return Array.from({ length: columns }, (_, at) => Math.max(1, edge(at + 1) - edge(at)));
}

/** A table in the style with an id. `paragraphAt` makes the paragraph of the cell in a row and column, both from 0. */
export function tableElement(
	table: NewTable,
	style: string,
	paragraphAt: (row: number, column: number) => XmlElement,
): XmlElement {
	const { columns, rows, autofit } = table;
	const widths = columnWidths(table);
	const properties = element("w:tblPr", {}, [
		element("w:tblStyle", { "w:val": style }),
		widthElement("w:tblW", autofit, { share: 1 }),
		...(autofit === "fixed" ? [element("w:tblLayout", { "w:type": "fixed" })] : []),
		element("w:tblLook", LOOK),
	]);
	const settings = widths.map((twips) =>
		element("w:tcPr", {}, [widthElement("w:tcW", autofit, { twips, share: 1 / columns })]),
	);
	// An edit finds a paragraph by its element, so every cell has elements of its own.
	const row = (_: unknown, at: number) =>
		element(
			"w:tr",
			{},
			settings.map((own, column) => element("w:tc", {}, [own, paragraphAt(at, column)])),
		);
	return element("w:tbl", {}, [
		properties,
		element(
			"w:tblGrid",
			{},
			widths.map((twips) => element("w:gridCol", { "w:w": twips })),
		),
		...Array.from({ length: rows }, row),
	]);
}

/** The document with the paragraph at a place split there, and the number of the paragraph that then starts there. */
function splitAt(document: OpenDocument, place: PressPlace, format: XmlElement | null) {
	const { paragraph, offset } = place;
	if (offset === 0) return { document, paragraph };
	const range = { in: place.in, paragraph, start: offset, to: paragraph, end: offset };
	const { pack } = replaceRange(document, range, "\n", format);
	return { document: openDocument(pack), paragraph: paragraph + 1 };
}

/** Inserts a table at a place in the Table Grid style, `format` being that of what is typed there, and puts the cursor in its first cell. */
export function insertTable(
	before: OpenDocument,
	place: PressPlace,
	table: NewTable,
	format: XmlElement | null,
): Change {
	const { document, paragraph } = splitAt(before, place, format);
	const { pack, id } = withTableGrid(document);
	const story = storyAt(document, place.in);
	const after = paragraphIn(story, paragraph);
	const above = story.blocks.slice(0, story.blocks.indexOf(after));
	const parting = above.at(-1)?.kind === "table" ? [element("w:p")] : [];
	const inserted = [...parting, tableElement(table, id, () => element("w:p")), after.element];
	const number = above.filter(({ kind }) => kind === "table").length + 1;
	const cell = { table: number, row: 1, column: 1 };
	return {
		pack: withPart(pack, story.part, replaceBlocks(story, new Map([[after.element, inserted]]))),
		selection: cursorAt({
			in: place.in === null ? cell : { ...cell, in: place.in },
			paragraph: 1,
			offset: 0,
		}),
	};
}
