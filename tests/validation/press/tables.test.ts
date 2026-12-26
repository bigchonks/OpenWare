import { expect, test } from "vitest";
import {
	blocksIn,
	dialogSettings,
	expectCursor,
	expectNear,
	expectSettings,
	find,
	makeLine,
	newDocument,
	openFile,
	place,
	problemAfter,
	random,
	saveDocx,
	stylesIn,
	TOLERANCE,
	tableAt,
	tableCount,
	textsIn,
	word,
} from "./support.ts";
import {
	cell,
	cursorCell,
	expectLengths,
	MARGIN,
	newTable,
	reportInCell,
	shownCell,
	TEXT_WIDTH,
	textsOf,
	widths,
} from "./support-tables.ts";

test("press.tables.grid", async () => {
	const values = random("press.tables.grid");
	const [columns, rows] = [values.int(2, 10), values.int(2, 8)];
	const tool = await newTable(columns, rows);
	const table = tableAt(tool, 1);
	expect(blocksIn(tool).map((block) => block.kind)).toEqual(["table", "paragraph"]);
	expect(textsOf(tool)).toEqual(Array.from({ length: rows }, () => Array(columns).fill("")));
	expect(table.style).toBe("Table Grid");
	expectNear(table.width, TEXT_WIDTH, TOLERANCE.about, "the table's width");
	expectNear(table.left, MARGIN, TOLERANCE.about, "the table's left border");
	expectLengths(widths(tool), Array(columns).fill(TEXT_WIDTH / columns), "column");
	expect(table.options).toEqual({
		headerRow: true,
		totalRow: false,
		bandedRows: true,
		firstColumn: true,
		lastColumn: false,
		bandedColumns: false,
	});
	expectCursor(tool, 1, 0, cell(1, 1));
	expect(textsIn(tool)).toEqual([""]);
	expect(stylesIn(tool)).toEqual(["Normal"]);
});

test("press.tables.dialog", async () => {
	const values = random("press.tables.dialog");
	const columns = values.int(3, 9);
	const tool = await newDocument();
	await tool.run("table.insert", { columns });
	expect(textsOf(tool)).toEqual(Array.from({ length: 2 }, () => Array(columns).fill("")));
	expectLengths(widths(tool), Array(columns).fill(TEXT_WIDTH / columns), "column");
	const other = await newDocument();
	const many = { columns: values.int(64, 200) };
	expect(await problemAfter(other, () => other.run("table.insert", many))).toBe(
		"The number must be between 1 and 63.",
	);
	expect(tableCount(other)).toBe(0);
	expect(textsIn(other)).toEqual([""]);
});

test("press.tables.split-paragraph", async () => {
	const values = random("press.tables.split-paragraph");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const offset = line.word(1, values.int(2, 6)).start;
	const tool = await openFile(line.file);
	await place(tool, 1, offset);
	await tool.run("table.insert", { columns: 2, rows: 2 });
	const docx = await saveDocx(tool);
	expect(docx.body.map((block) => block.kind)).toEqual(["paragraph", "table", "paragraph"]);
	expect(textsIn(docx)).toEqual([text.slice(0, offset), text.slice(offset)]);
	const table = tableAt(docx, 1);
	expect(table.styleId).toBe("TableGrid");
	expect(table.rows).toHaveLength(2);
	expect(find(table.xml, "w:tblPr/w:tblLayout")?.attributes["w:type"]).toBe("fixed");
	expectLengths(table.columns, [TEXT_WIDTH / 2, TEXT_WIDTH / 2], "w:gridCol");
});

test("press.tables.tab", async () => {
	const values = random("press.tables.tab");
	const { tool, report } = await reportInCell(values, 3, 3);
	const typed = word(values, report.table.flat());
	await tool.run("table.next-cell");
	await tool.run("text.type", { text: typed });
	expect(textsOf(tool)).toEqual([...report.table, [typed, "", ""]]);
	await tool.run("table.previous-cell");
	expect(cursorCell(tool)).toEqual(cell(3, 3));
	expect(tool.state().selection.text).toBe(report.table[2]?.[2]);
});

test("press.tables.typing", async () => {
	const values = random("press.tables.typing");
	const one = word(values);
	const two = word(values, [one]);
	const last = word(values, [one, two]);
	const tool = await newTable(2, 1);
	await tool.run("text.type", { text: one });
	await tool.run("text.type", { text: "\n" });
	await tool.run("text.type", { text: two });
	expect(tool.state().disabled).not.toContain("table.type-tab");
	await tool.run("table.type-tab");
	await tool.run("text.type", { text: last });
	expect(textsIn(tool, cell(1, 1))).toEqual([one, `${two}\t${last}`]);
	expect(shownCell(tool, cell(1, 2)).blocks.map((block) => block.kind)).toEqual(["paragraph"]);
	expect(textsOf(tool)).toEqual([[`${one}\n${two}\t${last}`, ""]]);
	expect(textsIn(tool)).toEqual([""]);
	await place(tool, 1);
	expect(tool.state().disabled).toContain("table.type-tab");
});

test("press.tables.settings", async () => {
	const tool = await newDocument();
	await expectSettings(tool, "press.tables");
	expect(await dialogSettings(tool, "table.insert")).toMatchObject({
		columns: 5,
		rows: 2,
		autofit: "fixed",
	});
	expect(await dialogSettings(tool, "table.insert", { columns: 63 })).toMatchObject({
		columns: 63,
	});
	expect(tableCount(tool)).toBe(0);
});
