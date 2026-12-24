import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument, openPackage } from "../../model/document.ts";
import { readPart, withPart } from "../../model/package.ts";
import { childElements, element, findChild, withChildren } from "../../model/xml.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** What a made table's cell is: its text, how many columns it spans, and whether it starts or goes on a merged one. */
interface MadeCell {
	readonly text?: string;
	readonly span?: number;
	readonly merge?: "restart" | "continue";
}

function cellElement({ text = "", span, merge }: MadeCell) {
	const properties = [
		...(span === undefined ? [] : [element("w:gridSpan", { "w:val": span })]),
		...(merge === undefined ? [] : [element("w:vMerge", { "w:val": merge })]),
	];
	const run = element("w:r", {}, [element("w:t", {}, [text])]);
	return element("w:tc", {}, [element("w:tcPr", {}, properties), element("w:p", {}, [run])]);
}

/** Opens a document that starts with a table of these cells, its columns 60, 80 and 100 pt wide. */
function openTable(rows: readonly (readonly MadeCell[])[]): void {
	const { pack, body } = currentDocument();
	const root = readPart(pack, body.part);
	const table = element("w:tbl", {}, [
		element("w:tblPr", {}, [element("w:tblW", { "w:w": 4800, "w:type": "dxa" })]),
		element(
			"w:tblGrid",
			{},
			[1200, 1600, 2000].map((width) => element("w:gridCol", { "w:w": width })),
		),
		...rows.map((cells) => element("w:tr", {}, cells.map(cellElement))),
	]);
	const holder = findChild(root, "w:body");
	if (holder === undefined) throw new Error("There is no body");
	const changed = withChildren(root, [withChildren(holder, [table, ...childElements(holder)])]);
	openPackage("made.docx", "docx", withPart(pack, body.part, changed));
}

function rowsShown() {
	const [table] = session.state().body;
	return table?.kind === "table" ? table.rows : [];
}

/** The texts of the table's rows, the cells parted by bars. */
function texts(): string[] {
	return rowsShown().map(({ cells }) =>
		cells
			.map(({ blocks }) =>
				blocks
					.flatMap((block) => (block.kind === "paragraph" ? block.runs : []))
					.map((run) => run.text)
					.join(""),
			)
			.join("|"),
	);
}

function widths(row = 0): number[] {
	return rowsShown()[row]?.cells.map(({ width }) => Math.round(width)) ?? [];
}

/** The w:vMerge of each cell, row by row. */
function merges(): string[] {
	const [table] = currentDocument().body.tables;
	return (table?.rows ?? []).map(({ cells }) =>
		cells
			.map(({ element: cell }) => findChild(cell, "w:tcPr/w:vMerge")?.attributes["w:val"] ?? "-")
			.join(" "),
	);
}

const PLAIN: MadeCell[][] = ["abc", "def", "ghi"].map((row) => [...row].map((text) => ({ text })));

/** The first two cells of the first column are one. */
const MERGED_DOWN: MadeCell[][] = [
	[{ text: "a", merge: "restart" }, { text: "b" }, { text: "c" }],
	[{ merge: "continue" }, { text: "e" }, { text: "f" }],
	[{ text: "g" }, { text: "h" }, { text: "i" }],
];

async function placeIn(row: number, column: number): Promise<void> {
	await session.run("text.place", { in: { table: 1, row, column } });
}

beforeEach(async () => {
	session = await createSession();
	openTable(PLAIN);
	await placeIn(2, 2);
});

test("A column that still fits widens the table, and one that does not shrinks all its columns", async () => {
	await session.run("table.insert-column-left");
	expect(texts()).toEqual(["a||b|c", "d||e|f", "g||h|i"]);
	expect(widths()).toEqual([60, 80, 80, 100]);
	await session.run("table.insert-column-right", { column: 4 });
	expect(widths()).toEqual([60, 80, 80, 100, 100]);
	await session.run("table.insert-column-right", { column: 5 });
	expect(widths()).toEqual([48, 65, 65, 81, 81, 81]);
});

test("Rows and columns inserted in a merged cell make it larger", async () => {
	openTable(MERGED_DOWN);
	await placeIn(3, 3);
	await session.run("table.insert-row-below", { row: 1 });
	expect(merges()).toEqual(["restart - -", "continue - -", "continue - -", "- - -"]);
	openTable([[{ text: "ab", span: 2 }, { text: "c" }], PLAIN[1] ?? []]);
	await placeIn(2, 1);
	await session.run("table.insert-column-right");
	expect(texts()).toEqual(["ab|c", "d||e|f"]);
	expect(widths()).toEqual([200, 100]);
});

test("Deleting where a merged cell starts leaves the rest of it a cell of its own", async () => {
	openTable(MERGED_DOWN);
	await placeIn(1, 2);
	await session.run("table.delete-rows");
	expect(texts()).toEqual(["|e|f", "g|h|i"]);
	expect(merges()).toEqual(["restart - -", "- - -"]);
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 2 });
});

test("Deleting a column narrows the cells that span it", async () => {
	openTable([[{ text: "ab", span: 2 }, { text: "c" }], PLAIN[1] ?? []]);
	await placeIn(2, 1);
	await session.run("table.delete-columns");
	expect(texts()).toEqual(["ab|c", "e|f"]);
	expect(widths()).toEqual([80, 100]);
	const [table] = currentDocument().body.tables;
	expect(findChild(table?.element, "w:tblPr/w:tblW")?.attributes["w:w"]).toBe("3600");
});

test("The cursor goes to the last row or column when those deleted were the last", async () => {
	await placeIn(3, 3);
	await session.run("table.delete-rows");
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 3 });
	await session.run("table.delete-columns");
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 2 });
});

test("Selected cells are inserted and deleted together, whole rows and columns too", async () => {
	await session.run("table.select", { row: 1, column: 2, toRow: 2, toColumn: 3 });
	await session.run("table.insert-cells", { shift: "right" });
	expect(texts()).toEqual(["a|||b|c", "d|||e|f", "g|h|i"]);
	expect(session.state().selection.cells).toHaveLength(4);
	await session.run("table.delete-cells");
	expect(texts()).toEqual(["a|b|c", "d|e|f", "g|h|i"]);
	await session.run("table.select", { row: 1, column: 2, toRow: 2, toColumn: 2 });
	await session.run("table.insert-cells", { shift: "column" });
	expect(texts()).toEqual(["a||b|c", "d||e|f", "g||h|i"]);
	await session.run("table.delete-cells", { shift: "column" });
	await placeIn(2, 1);
	await session.run("table.insert-cells", { shift: "row" });
	expect(texts()).toEqual(["a|b|c", "||", "d|e|f", "g|h|i"]);
	await session.run("table.delete-cells", { shift: "row" });
	expect(texts()).toEqual(["a|b|c", "d|e|f", "g|h|i"]);
});

test("Backspace deletes whole rows, columns and tables, and Delete only their text", async () => {
	const backspace = () => session.run("text.delete", { what: "character-before" });
	await session.run("table.select", { what: "row" });
	await session.run("text.delete");
	expect(texts()).toEqual(["a|b|c", "||", "g|h|i"]);
	await backspace();
	expect(texts()).toEqual(["a|b|c", "g|h|i"]);
	await placeIn(2, 2);
	await session.run("table.select", { what: "column" });
	await backspace();
	expect(texts()).toEqual(["a|c", "g|i"]);
	await session.run("table.select", { what: "cell" });
	await backspace();
	expect(texts()).toEqual(["a|c", "g|"]);
	await session.run("table.select", { what: "table" });
	await backspace();
	expect(session.state().body.map(({ kind }) => kind)).toEqual(["paragraph"]);
	await session.run("edit.undo");
	expect(texts()).toEqual(["a|c", "g|"]);
});

test("Deleting every row or column deletes the table, and each change is one step", async () => {
	await session.run("table.select", { what: "column", toColumn: 3, column: 1 });
	await session.run("table.delete-columns");
	expect(session.state().body.map(({ kind }) => kind)).toEqual(["paragraph"]);
	expect(session.state().undo).toEqual(["Delete Columns"]);
	expect(session.state().disabled).toContain("table.delete");
});

test("A table in a cell is edited and deleted without the one around it", async () => {
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("table.insert-row-below");
	const around = { table: 1, row: 2, column: 2 };
	expect(session.state().selection.cells).toEqual([
		{ table: 1, row: 2, column: 1, in: around },
		{ table: 1, row: 2, column: 2, in: around },
	]);
	await session.run("table.delete");
	expect(texts()).toEqual(["a|b|c", "d|e|f", "g|h|i"]);
	expect(session.state().selection.cursor).toEqual({ in: around, paragraph: 1, offset: 0 });
});

test("Rows, columns and shifts that are not there are problems and change nothing", async () => {
	const refused = [
		["table.insert-row-above", { row: 4 }, "Table 1 has no row 4."],
		["table.insert-row-below", { row: null }, "row must be a whole number."],
		["table.insert-column-left", { column: 0 }, "Table 1 has no column 0."],
		["table.insert-column-right", { column: 1e308 }, "Table 1 has no column"],
		["table.insert-cells", { shift: "left" }, "shift must be one of right, down, row, column."],
		["table.delete-cells", { shift: "down" }, "shift must be one of left, up, row, column."],
	] as const;
	for (const [command, args, message] of refused) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(session.state().undo).toEqual([]);
});

test("A table never has more than 63 columns", async () => {
	const most = "The number must be between 1 and 63.";
	for (let columns = 3; columns < 48; columns *= 2) {
		await session.run("table.select", { what: "table" });
		await session.run("table.insert-column-right");
	}
	await session.run("table.select", { what: "table" });
	await expect(session.run("table.insert-column-right")).rejects.toThrow(most);
	await expect(session.run("table.insert-cells", { shift: "right" })).rejects.toThrow(most);
	expect(widths()).toHaveLength(48);
});
