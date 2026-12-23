import { expect, test } from "vitest";
import {
	dialogSettings,
	expectCursor,
	expectNear,
	expectSettings,
	random,
	TOLERANCE,
	tableAt,
	tableCount,
	textAt,
} from "./support.ts";
import {
	block,
	expectCells,
	expectLengths,
	reportInCell,
	TEXT_WIDTH,
	THIRD,
	textsOf,
	turned,
	widths,
} from "./support-tables.ts";

const EMPTY = ["", "", ""];

test("press.table-rows.rows", async () => {
	const { tool, report } = await reportInCell(random("press.table-rows.rows"));
	const [head = [], second = [], third = []] = report.table;
	await tool.run("table.insert-row-below");
	expect(textsOf(tool)).toEqual([head, EMPTY, second, third]);
	expectCells(tool, block([2, 2], [1, 3]));
	await tool.run("table.select", { what: "row", table: 1, row: 3, toRow: 4 });
	await tool.run("table.insert-row-above");
	expect(textsOf(tool)).toEqual([head, EMPTY, EMPTY, EMPTY, second, third]);
});

test("press.table-rows.columns", async () => {
	const values = random("press.table-rows.columns");
	const column = values.int(1, 3);
	const { tool, report } = await reportInCell(values, 1, column);
	await tool.run("table.insert-column-right");
	expect(textsOf(tool)).toEqual(report.table.map((row) => row.toSpliced(column, 0, "")));
	expectLengths(widths(tool), Array(4).fill(TEXT_WIDTH / 4), "column");
	expectNear(tableAt(tool, 1).width, TEXT_WIDTH, TOLERANCE.about, "the table's width");
	expectCells(tool, block([1, 3], [column + 1, column + 1]));
});

test("press.table-rows.insert-cells", async () => {
	const values = random("press.table-rows.insert-cells");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool, report } = await reportInCell(values, row, column);
	await tool.run("table.insert-cells");
	const columns = turned(report.table).map((texts, index) =>
		index === column - 1 ? texts.toSpliced(row - 1, 0, "") : [...texts, ""],
	);
	expect(textsOf(tool)).toEqual(turned(columns));
	const other = await reportInCell(values, row, column);
	await other.tool.run("table.insert-cells", { shift: "right" });
	expect(textsOf(other.tool)).toEqual(
		other.report.table.map((texts, index) =>
			index === row - 1 ? texts.toSpliced(column - 1, 0, "") : texts,
		),
	);
});

test("press.table-rows.delete-cells", async () => {
	const values = random("press.table-rows.delete-cells");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool, report } = await reportInCell(values, row, column);
	await tool.run("table.delete-cells");
	expect(textsOf(tool)).toEqual(
		report.table.map((texts, index) =>
			index === row - 1 ? texts.toSpliced(column - 1, 1) : texts,
		),
	);
	const other = await reportInCell(values, row, column);
	await other.tool.run("table.delete-cells", { shift: "up" });
	const columns = turned(other.report.table).map((texts, index) =>
		index === column - 1 ? [...texts.toSpliced(row - 1, 1), ""] : texts,
	);
	expect(textsOf(other.tool)).toEqual(turned(columns));
});

test("press.table-rows.delete", async () => {
	const values = random("press.table-rows.delete");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool, report } = await reportInCell(values, row, column);
	await tool.run("table.delete-rows");
	const rows = report.table.toSpliced(row - 1, 1);
	expect(textsOf(tool)).toEqual(rows);
	await tool.run("table.delete-columns");
	expect(textsOf(tool)).toEqual(rows.map((texts) => texts.toSpliced(column - 1, 1)));
	expectNear(tableAt(tool, 1).width, 2 * THIRD, TOLERANCE.about, "the table's width");
	await tool.run("table.delete");
	expect(tableCount(tool)).toBe(0);
	expectCursor(tool, 11, 0);
	expect(textAt(tool, 11)).toBe(report.paragraph(11).text);
});

test("press.table-rows.settings", async () => {
	const { tool, report } = await reportInCell(random("press.table-rows.settings"));
	await expectSettings(tool, "press.table-rows");
	expect(await dialogSettings(tool, "table.insert-cells")).toMatchObject({ shift: "down" });
	expect(await dialogSettings(tool, "table.delete-cells")).toMatchObject({ shift: "left" });
	expect(textsOf(tool)).toEqual(report.table);
});
