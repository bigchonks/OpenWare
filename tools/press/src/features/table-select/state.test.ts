import type { PressCellIn } from "@openware/tool-sdk/headless";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument, openPackage, selection } from "../../model/document.ts";
import { cellAreas } from "../../model/hit-test.ts";
import type { OfficePackage } from "../../model/package.ts";
import { readPart, withPart } from "../../model/package.ts";
import { type BlockState, currentLayout } from "../../model/state.ts";
import { childElements, element, withChildren, type XmlElement } from "../../model/xml.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** Puts the cursor in a cell of Table 1. */
async function placeIn(row: number, column: number): Promise<void> {
	await session.run("text.place", { in: { table: 1, row, column } });
}

/** A 3 x 3 table with a letter in each cell, from a to i. */
beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3 });
	for (const letter of "abcdefgh") {
		await session.run("text.type", { text: letter });
		await session.run("table.next-cell");
	}
	await session.run("text.type", { text: "i" });
});

/** The selected cells as "row,column". */
function cells(): string[] {
	const shown: readonly PressCellIn[] = session.state().selection.cells;
	return shown.map(({ row, column }) => `${row},${column}`);
}

function texts(): string[] {
	const [table] = session.state().body;
	if (table?.kind !== "table") return [];
	return table.rows.map((row) =>
		row.cells
			.map(({ blocks }) =>
				blocks
					.flatMap((block) => (block.kind === "paragraph" ? block.runs : []))
					.map((run) => run.text)
					.join(""),
			)
			.join("|"),
	);
}

function alignOf(block: BlockState): string {
	return block.kind === "paragraph" ? block.align : "";
}

/** An element whose descendants named `name` are changed, each told its number from 0. */
function changeEach(
	parent: XmlElement,
	name: string,
	change: (found: XmlElement, index: number) => XmlElement,
): XmlElement {
	let count = -1;
	const visit = (each: XmlElement): XmlElement => {
		if (each.name === name) {
			count += 1;
			return change(each, count);
		}
		return withChildren(each, childElements(each).map(visit));
	};
	return visit(parent);
}

/** The document with a w:tcPr property added to some of its cells, by their numbers from 0. */
function withCellProperties(properties: ReadonlyMap<number, XmlElement>): OfficePackage {
	const { pack, body } = currentDocument();
	const changed = changeEach(readPart(pack, body.part), "w:tc", (cell, index) => {
		const added = properties.get(index);
		if (added === undefined) return cell;
		return changeEach(cell, "w:tcPr", (own) => withChildren(own, [...childElements(own), added]));
	});
	return withPart(pack, body.part, changed);
}

test("Rows and columns reach as far as the cells that are selected or named", async () => {
	await placeIn(1, 1);
	await session.run("table.select", { toRow: 2 });
	expect(cells()).toEqual(["1,1", "2,1"]);
	await session.run("table.select", { what: "row" });
	expect(cells()).toEqual(["1,1", "1,2", "1,3", "2,1", "2,2", "2,3"]);
	expect(session.state().selection).toMatchObject({
		text: "a\tb\tc\nd\te\tf",
		ranges: [],
		cursor: { in: { table: 1, row: 2, column: 3 }, paragraph: 1, offset: 0 },
	});
	await session.run("table.select", { what: "column", column: 3, toColumn: 2 });
	expect(cells()).toEqual(["1,2", "1,3", "2,2", "2,3", "3,2", "3,3"]);
	expect(session.state().menus).toContain("Table");
});

test("A cell merged down is selected once, with all the rows it covers", async () => {
	const merged = withCellProperties(
		new Map([
			[0, element("w:vMerge", { "w:val": "restart" })],
			[3, element("w:vMerge")],
		]),
	);
	openPackage("merged.docx", "docx", merged);
	await session.run("table.select", { table: 1, row: 2, column: 2, toColumn: 1 });
	expect(cells()).toEqual(["1,1", "1,2", "2,2"]);
	await session.run("table.select", { what: "column", table: 1, row: 1, column: 1 });
	expect(cells()).toEqual(["1,1", "3,1"]);
	await placeIn(3, 1);
	await session.run("table.move-cursor", { to: "column-start" });
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 1 });
});

test("Shift and the arrow keys take the selected cells further, and Left and Right leave them", async () => {
	await placeIn(2, 2);
	await session.run("table.move-cursor", { to: "row-end", extend: true });
	await session.run("text.move", { to: "line-down", extend: true });
	await session.run("text.move", { to: "line-down", extend: true });
	expect(cells()).toEqual(["2,2", "2,3", "3,2", "3,3"]);
	await session.run("text.move", { to: "character-left", extend: true });
	expect(cells()).toEqual(["2,2", "3,2"]);
	await session.run("text.move", { to: "character-right" });
	expect(cells()).toEqual([]);
	expect(session.state().selection.cursor).toEqual({
		...{ in: { table: 1, row: 3, column: 2 }, paragraph: 1 },
		offset: 1,
	});
});

test("Typing takes the place of the text of all the selected cells, in one step", async () => {
	await placeIn(1, 1);
	await session.run("table.select", { what: "column" });
	await session.run("text.bold");
	const steps = session.state().undo.length;
	await session.run("text.type", { text: "x" });
	expect(texts()).toEqual(["x|b|c", "|e|f", "|h|i"]);
	expect(session.state().pressed).toContain("Bold");
	expect(session.state().undo).toHaveLength(steps + 1);
	await session.run("edit.undo");
	expect(texts()).toEqual(["a|b|c", "d|e|f", "g|h|i"]);
	expect(cells()).toEqual(["1,1", "2,1", "3,1"]);
});

test("The selected cells stay marked on the page once their text is formatted", async () => {
	const marked = () => {
		const selected = selection();
		return selected.kind === "cells" ? cellAreas(currentLayout(), selected).length : 0;
	};
	await session.run("table.select", { what: "column", column: 2 });
	expect(marked()).toBe(3);
	await session.run("text.bold");
	expect(marked()).toBe(3);
});

test("Paragraph formatting and Escape act on the selected cells", async () => {
	await session.run("table.select", { what: "row", row: 1 });
	await session.run("paragraph.align-centre");
	const [table] = session.state().body;
	const rows = table?.kind === "table" ? table.rows : [];
	const aligned = rows.map((row) => row.cells.flatMap(({ blocks }) => blocks.map(alignOf)));
	expect(aligned.map((row) => new Set(row))).toEqual([
		new Set(["centre"]),
		new Set(["left"]),
		new Set(["left"]),
	]);
	await session.run("select.none");
	expect(cells()).toEqual([]);
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 3 });
});

test("A nested table is named by the cell around it", async () => {
	const around = { table: 1, row: 2, column: 2 };
	await placeIn(2, 2);
	await session.run("table.insert", { columns: 2, rows: 2 });
	await session.run("text.place", { paragraph: 1 });
	await session.run("table.select", { what: "row", table: 1, row: 2, in: around });
	expect(session.state().selection.cells).toEqual([
		{ table: 1, row: 2, column: 1, in: around },
		{ table: 1, row: 2, column: 2, in: around },
	]);
});

test("Tables, rows and columns that are not there are problems and leave the selection", async () => {
	await placeIn(1, 2);
	const before = session.state().selection;
	const refused = [
		[{ table: 3 }, "There is no table 3."],
		[{ row: 1e9 }, "Table 1 has no row 1000000000."],
		[{ toRow: 0 }, "Table 1 has no row 0."],
		[{ row: 2, column: 4 }, "Row 2 has no column 4."],
		[{ toColumn: -1 }, "Row 1 has no column -1."],
		[{ what: "page" }, "what must be one of cell, row, column, table."],
		[{ in: { table: 1, row: 9, column: 1 }, table: 1 }, "There is no text there."],
	] as const;
	for (const [args, message] of refused) {
		await expect(session.run("table.select", args)).rejects.toThrow(message);
		expect(session.state().selection).toEqual(before);
	}
	await session.run("text.place", { paragraph: 1 });
	await expect(session.run("table.select")).rejects.toThrow("table must be a whole number.");
	expect(session.state().disabled).toContain("table.move-cursor");
});
