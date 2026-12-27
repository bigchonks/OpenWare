import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument, openPackage } from "../../model/document.ts";
import { placeAtPoint } from "../../model/hit-test.ts";
import { readPart, withPart } from "../../model/package.ts";
import { parseXml } from "../../model/parse-xml.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { childElements, findChild, withChildren } from "../../model/xml.ts";
import { tableMergeActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

/** The XML of a cell: its text, and what its w:tcPr holds after its width. */
function cell(text: string, properties = ""): string {
	const run = text === "" ? "" : `<w:r><w:t>${text}</w:t></w:r>`;
	const width = '<w:tcW w:w="1600" w:type="dxa"/>';
	return `<w:tc><w:tcPr>${width}${properties}</w:tcPr><w:p>${run}</w:p></w:tc>`;
}

const row = (cells: readonly string[], settings = "") =>
	`<w:tr>${settings === "" ? "" : `<w:trPr>${settings}</w:trPr>`}${cells.join("")}</w:tr>`;

/** Opens a document that starts with a table of these rows, its three columns 80 pt wide. */
function openTable(rows: readonly string[]): void {
	const { pack, body } = currentDocument();
	const root = readPart(pack, body.part);
	const grid = '<w:gridCol w:w="1600"/>'.repeat(3);
	const width = '<w:tblPr><w:tblW w:w="4800" w:type="dxa"/></w:tblPr>';
	const names = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
	const text = new TextEncoder().encode(
		`<w:tbl ${names}>${width}<w:tblGrid>${grid}</w:tblGrid>${rows.join("")}</w:tbl>`,
	);
	const table = parseXml(text);
	const holder = findChild(root, "w:body");
	if (holder === undefined) throw new Error("There is no body");
	const changed = withChildren(root, [withChildren(holder, [table, ...childElements(holder)])]);
	openPackage("made.docx", "docx", withPart(pack, body.part, changed));
}

function rowsNow() {
	return currentDocument().body.tables[0]?.rows ?? [];
}

/** Each cell of the first table as its texts, its span and its w:vMerge, such as "a+b 2 restart". */
function shown(): string[][] {
	const [table] = session.state().body;
	const states = table?.kind === "table" ? table.rows : [];
	return rowsNow().map(({ cells }, index) =>
		cells.map(({ element, span }, at) => {
			const texts = (states[index]?.cells[at]?.blocks ?? []).map((block) =>
				block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "table",
			);
			const merge = findChild(element, "w:tcPr/w:vMerge")?.attributes["w:val"];
			const parts = [texts.join("+"), span === 1 ? "" : String(span), merge ?? ""];
			return parts.filter((part) => part !== "").join(" ");
		}),
	);
}

function widths(index = 0): number[] {
	const [table] = session.state().body;
	const cells = table?.kind === "table" ? table.rows[index]?.cells : undefined;
	return cells?.map(({ width }) => Math.round(width)) ?? [];
}

const PLAIN = ["abc", "def", "ghi"].map((letters) => row([...letters].map((text) => cell(text))));

/** The first two cells of the first column are one. */
const MERGED_DOWN = [
	row([cell("a", '<w:vMerge w:val="restart"/>'), cell("b"), cell("c")]),
	row([cell("", "<w:vMerge/>"), cell("e"), cell("f")]),
	row(["g", "h", "i"].map((text) => cell(text))),
];

const placeIn = (rowNumber: number, column: number) =>
	session.run("text.place", { in: { table: 1, row: rowNumber, column } });

const selectFrom = (from: readonly [number, number], to: readonly [number, number]) =>
	session.run("table.select", {
		...{ table: 1, row: from[0], column: from[1] },
		...{ toRow: to[0], toColumn: to[1] },
	});

beforeEach(async () => {
	session = await createSession();
	openTable(PLAIN);
	await placeIn(2, 2);
});

test("Merges a block of cells into one with the text of those that have some", async () => {
	openTable([row([cell("a"), cell(""), cell("c")]), ...PLAIN.slice(1)]);
	await selectFrom([1, 1], [2, 2]);
	await session.run("table.merge-cells");
	expect(shown()).toEqual([
		["a+d+e 2 restart", "c"],
		["2 continue", "f"],
		["g", "h", "i"],
	]);
	expect(widths()).toEqual([160, 80]);
	expect(session.state().selection.cells).toEqual([{ table: 1, row: 1, column: 1 }]);
	expect(session.state().disabled).toContain("table.merge-cells");
	await session.run("edit.undo");
	expect(shown()[1]).toEqual(["d", "e", "f"]);
});

test("Empty cells merge into one with one empty paragraph", async () => {
	openTable([row([cell(""), cell(""), cell("c")])]);
	await selectFrom([1, 1], [1, 2]);
	await session.run("table.merge-cells");
	expect(shown()).toEqual([["2", "c"]]);
	expect(rowsNow()[0]?.cells[0]?.story.paragraphs).toHaveLength(1);
});

test("Merging takes in the whole of a merged cell that the selection reaches", async () => {
	openTable(MERGED_DOWN);
	await selectFrom([1, 1], [1, 2]);
	await session.run("table.merge-cells");
	expect(shown()).toEqual([
		["a+b+e 2 restart", "c"],
		["2 continue", "f"],
		["g", "h", "i"],
	]);
});

test("A place in a row that a merged cell goes on in is in that cell", async () => {
	openTable(MERGED_DOWN);
	await placeIn(2, 1);
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 1 });
});

test("A cell merged down has no lines inside it, and a click in its lower part goes to its text", async () => {
	const line =
		'<w:tcBorders><w:top w:val="single" w:sz="4"/><w:bottom w:val="single" w:sz="4"/></w:tcBorders>';
	openTable([
		row([cell("a", `<w:vMerge w:val="restart"/>${line}`), cell("b", line), cell("c")]),
		row([cell("", `<w:vMerge/>${line}`), cell("e", line), cell("f")]),
	]);
	const layout = shownLayout();
	const cells = layout.pages[0]?.cells ?? [];
	const drawn = cells.map(({ frame }) => [
		frame.borders.top !== null,
		frame.borders.bottom !== null,
	]);
	expect([drawn[0], drawn[1], drawn[3], drawn[4]]).toEqual([
		[true, false],
		[true, true],
		[false, true],
		[true, true],
	]);
	const lower = cells[3];
	if (lower === undefined) throw new Error("The merged cell has no lower part");
	const point = { page: 0, x: lower.left + 40, y: lower.top + lower.height / 2 };
	expect(placeAtPoint(layout, point, "body")).toEqual({
		in: { table: 1, row: 1, column: 1 },
		paragraph: 1,
		offset: 1,
	});
});

test("Splitting into rows makes the cells beside go on through them, and shares out a set height", async () => {
	const height = '<w:trHeight w:val="900"/>';
	openTable([PLAIN[0] ?? "", row([cell("d"), cell("e"), cell("f")], height)]);
	await placeIn(2, 2);
	await session.run("table.split-cells", { columns: 1, rows: 3 });
	expect(shown()).toEqual([
		["a", "b", "c"],
		["d restart", "e", "f restart"],
		["continue", "", "continue"],
		["continue", "", "continue"],
	]);
	const heights = rowsNow().map(({ element }) => findChild(element, "w:trPr/w:trHeight"));
	expect(heights.map((each) => each?.attributes["w:val"])).toEqual([
		undefined,
		"300",
		"300",
		"300",
	]);
});

test("A cell merged down splits along the rows that it has", async () => {
	openTable(MERGED_DOWN);
	await placeIn(1, 1);
	await session.run("table.split-cells", { columns: 1, rows: 2 });
	expect(shown()).toEqual([
		["a", "b", "c"],
		["", "e", "f"],
		["g", "h", "i"],
	]);
	openTable(MERGED_DOWN);
	await placeIn(1, 1);
	await session.run("table.split-cells", { columns: 1, rows: 3 });
	expect(shown()).toEqual([
		["a", "b restart", "c restart"],
		["", "continue", "continue"],
		["", "e", "f"],
		["g", "h", "i"],
	]);
});

test("Splits each selected cell, or the one they are merged into", async () => {
	await selectFrom([1, 1], [1, 2]);
	await session.run("table.split-cells", { columns: 2, rows: 1, merge: false });
	expect(shown()).toEqual([
		["a", "", "b", "", "c"],
		["d 2", "e 2", "f"],
		["g 2", "h 2", "i"],
	]);
	expect(widths()).toEqual([40, 40, 40, 40, 80]);
	await session.run("edit.undo");
	await selectFrom([1, 1], [2, 2]);
	await session.run("table.split-cells", { columns: 2, rows: 1 });
	expect(shown()).toEqual([
		["a+b+d+e restart", "restart", "c"],
		["continue", "continue", "f"],
		["g", "h", "i"],
	]);
});

test("A merged cell splits back along the columns that are there", async () => {
	await selectFrom([2, 1], [2, 2]);
	await session.run("table.merge-cells");
	await session.run("table.split-cells", { columns: 2, rows: 1 });
	expect(shown()[1]).toEqual(["d+e", "", "f"]);
	expect(widths(1)).toEqual([80, 80, 80]);
});

test("The dialog's box for merging first is on only with several cells", async () => {
	const settings = (typed: object = {}) =>
		session.run("dialog.settings", { command: "table.split-cells", settings: typed });
	expect(await settings()).toEqual({ columns: 2, rows: 1, merge: false });
	expect(await settings({ merge: true })).toEqual({ columns: 2, rows: 1, merge: false });
	await session.run("table.select", { what: "row" });
	expect(await settings()).toEqual({ columns: 2, rows: 1, merge: true });
	expect(await settings({ merge: false, rows: 4 })).toEqual({ columns: 2, rows: 4, merge: false });
});

test("Splits a table in two, or adds a paragraph above it, the cursor there", async () => {
	await session.run("table.split");
	expect(session.state().body.map(({ kind }) => kind)).toEqual([
		...["table", "paragraph", "table", "paragraph"],
	]);
	expect(session.state().selection.cursor).toEqual({ in: null, paragraph: 1, offset: 0 });
	await session.run("text.place", { in: { table: 2, row: 1, column: 3 } });
	await session.run("table.split");
	expect(session.state().body.map(({ kind }) => kind)).toEqual([
		...["table", "paragraph", "paragraph", "table", "paragraph"],
	]);
	expect(session.state().selection.cursor?.paragraph).toBe(2);
});

test("Splitting inside a merged cell starts it anew in the lower table", async () => {
	openTable(MERGED_DOWN);
	await placeIn(2, 2);
	await session.run("table.split");
	const [, lower] = currentDocument().body.tables;
	expect(lower?.rows[0]?.cells.map(({ continues }) => continues)).toEqual([false, false, false]);
	expect(shown()).toHaveLength(1);
});

test("A table in a cell is split without the one around it", async () => {
	await session.run("table.insert", { columns: 1, rows: 2 });
	const around = { table: 1, row: 2, column: 2 };
	await session.run("text.place", { in: { table: 1, row: 2, column: 1, in: around } });
	await session.run("table.split");
	expect(currentDocument().body.tables).toHaveLength(1);
	expect(rowsNow()[1]?.cells[1]?.story.tables).toHaveLength(2);
	expect(session.state().selection.cursor).toEqual({ in: around, paragraph: 1, offset: 0 });
});

test("Numbers out of range, and tables too large, are problems and change nothing", async () => {
	const before = shown();
	const columns = "The number must be between 1 and 63.";
	const refused = [
		[{ columns: 0 }, columns],
		[{ columns: 64 }, columns],
		[{ columns: "2" }, columns],
		[{ columns: null }, columns],
		[{ rows: 1e308 }, "The number must be between 1 and 32767."],
		[{ rows: 32_767 }, "The number must be between 1 and 32767."],
		[{ columns: 63, rows: 30_000 }, columns],
		[{ columns: 60, rows: 30_000 }, "A table can have at most 200000 cells."],
		[{ merge: 1 }, "merge must be true or false."],
	] as const;
	for (const [args, message] of refused) {
		await expect(session.run("table.split-cells", args)).rejects.toThrow(message);
	}
	expect(shown()).toEqual(before);
	expect(session.state().undo).toEqual([]);
});

test("Nothing is offered outside a table or while Viewing", async () => {
	const ids = ["table.merge-cells", "table.split-cells", "table.split"];
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toEqual(expect.arrayContaining(ids));
	await session.run("tracking.mode", { mode: "Editing" });
	const { menu } = tableMergeActions(session, session.state());
	expect(menu.map(({ disabled }) => disabled)).toEqual([true, false, false]);
	await session.run("text.place", { paragraph: 1 });
	expect(session.state().disabled).toEqual(expect.arrayContaining(ids));
});
