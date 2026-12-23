import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	paragraphAt,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	tableCount,
	tableTexts,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import {
	cell,
	cursorCell,
	expectLengths,
	placeInCell,
	reportInCell,
	savedCell,
	savedWidth,
	sum,
	TEXT_WIDTH,
	THIRD,
	textsOf,
	turned,
	widths,
} from "./support-tables.ts";

test("press.table-merge.row", async () => {
	const values = random("press.table-merge.row");
	const row = values.int(1, 3);
	const { tool, report } = await reportInCell(values, row);
	await tool.run("table.select", { what: "row" });
	await tool.run("table.merge-cells");
	const docx = await saveDocx(tool);
	const table = tableAt(docx, 1);
	expect(table.rows.map((each) => each.cells.length)).toEqual(
		[1, 2, 3].map((each) => (each === row ? 1 : 3)),
	);
	expect(savedCell(docx, cell(row, 1)).span).toBe(3);
	expectNear(savedWidth(table, row, 1), TEXT_WIDTH, TOLERANCE.about, "the merged cell's width");
	expect(textsIn(docx, cell(row, 1))).toEqual(report.table[row - 1]);
});

test("press.table-merge.down", async () => {
	const values = random("press.table-merge.down");
	const column = values.int(1, 3);
	const { tool, report } = await reportInCell(values, 2, column);
	const [, first = "", second = ""] = turned(report.table)[column - 1] ?? [];
	await tool.run("table.select", { what: "cell", toRow: 3 });
	await tool.run("table.merge-cells");
	const docx = await saveDocx(tool);
	expect(textsIn(docx, cell(2, column))).toEqual([first, second]);
	expect(tableAt(docx, 1).rows.map((row) => row.cells[column - 1]?.merge)).toEqual([
		null,
		"start",
		"continue",
	]);
	await placeInCell(tool, 3, column);
	expect([cell(2, column), cell(3, column)]).toContainEqual(cursorCell(tool));
	expect(tool.state().disabled).toContain("table.merge-cells");
	const typed = word(values, report.table.flat());
	await tool.run("text.type", { text: typed });
	expect(textsIn(tool, cell(2, column)).join("\n"), "the merged cell's text").toContain(typed);
});

test("press.table-merge.split", async () => {
	const values = random("press.table-merge.split");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool, report } = await reportInCell(values, row, column);
	await tool.run("table.split-cells");
	const docx = await saveDocx(tool);
	const table = tableAt(docx, 1);
	expect(tableTexts(table)).toEqual(
		report.table.map((texts, index) =>
			index === row - 1 ? texts.toSpliced(column, 0, "") : texts,
		),
	);
	const halves = [column, column + 1].map((each) => savedWidth(table, row, each));
	expectLengths(halves, [THIRD / 2, THIRD / 2], "the new cell");
	expect(table.rows.map((each) => each.cells.map((one) => one.span))).toEqual(
		[1, 2, 3].map((each) =>
			each === row ? [1, 1, 1, 1] : [1, 2, 3].map((one) => (one === column ? 2 : 1)),
		),
	);
	expect(table.columns).toHaveLength(4);
});

test("press.table-merge.split-table", async () => {
	const values = random("press.table-merge.split-table");
	const row = values.int(2, 3);
	const { tool, report } = await reportInCell(values, row, values.int(1, 3));
	await tool.run("table.split");
	expect(tableCount(tool)).toBe(2);
	expect(textsOf(tool, 1)).toEqual(report.table.slice(0, row - 1));
	expect(textsOf(tool, 2)).toEqual(report.table.slice(row - 1));
	expect(textAt(tool, 11)).toBe("");
	expect(paragraphAt(tool, 11).style).toBe("Normal");
	expect(textAt(tool, 12)).toBe(report.paragraph(11).text);
	const kinds = tool.state().body.map((block) => block.kind);
	expect(kinds.slice(10)).toEqual(["table", "paragraph", "table", "paragraph"]);
});

test("press.table-merge.nested", async () => {
	const values = random("press.table-merge.nested");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool, report } = await reportInCell(values, row, column);
	const inner = word(values, report.table.flat());
	await tool.run("table.insert", { columns: 2, rows: 2 });
	await tool.run("text.type", { text: inner });
	const docx = await saveDocx(tool);
	const outer = cell(row, column);
	const nested = tableAt(docx, 1, outer);
	expect(nested.rows).toHaveLength(2);
	expect(tableTexts(nested)[0]?.[0]).toBe(inner);
	expect(sum(nested.columns), "the nested table's width").toBeLessThanOrEqual(
		savedWidth(tableAt(docx, 1), row, column) + TOLERANCE.length,
	);
	expect(savedCell(docx, outer).blocks.at(-1)?.kind).toBe("paragraph");
	expect(tableCount(docx)).toBe(1);
	expect(tableAt(docx, 1).rows).toHaveLength(3);
});

test("press.table-merge.settings", async () => {
	const { tool, report } = await reportInCell(random("press.table-merge.settings"));
	await expectSettings(tool, "press.table-merge");
	expect(await dialogSettings(tool, "table.split-cells")).toMatchObject({ columns: 2, rows: 1 });
	expect(textsOf(tool)).toEqual(report.table);
	expect(widths(tool)).toHaveLength(3);
});
