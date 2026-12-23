import { expect, test } from "vitest";
import {
	expectSelected,
	makeDocument,
	openFile,
	type Press,
	paragraphsIn,
	problemAfter,
	random,
	select,
	selectText,
	tableCount,
	textsIn,
} from "./support.ts";
import {
	block,
	cell,
	cursorCell,
	expectCells,
	placeInCell,
	reportInCell,
	textsOf,
} from "./support-tables.ts";

test("press.table-select.menu", async () => {
	const values = random("press.table-select.menu");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool } = await reportInCell(values, row, column);
	await tool.run("table.select", { what: "row" });
	expectCells(tool, block([row, row], [1, 3]));
	await placeInCell(tool, row, column);
	await tool.run("table.select", { what: "column" });
	expectCells(tool, block([1, 3], [column, column]));
	await tool.run("table.select", { what: "table" });
	expectCells(tool, block([1, 3], [1, 3]));
});

/** Whether all the text of each cell of Table 1 is bold, row by row. */
function boldCells(tool: Press): boolean[][] {
	return textsOf(tool).map((row, index) =>
		row.map((_, column) =>
			paragraphsIn(tool, cell(index + 1, column + 1)).every((paragraph) =>
				paragraph.runs.every((run) => run.bold),
			),
		),
	);
}

test("press.table-select.block", async () => {
	const values = random("press.table-select.block");
	const report = makeDocument(values);
	const [top, left] = [values.int(1, 2), values.int(1, 2)];
	const tool = await openFile(report.file);
	await tool.run("table.select", {
		...{ what: "cell", table: 1, row: top, column: left },
		...{ toRow: top + 1, toColumn: left + 1 },
	});
	expectCells(tool, block([top, top + 1], [left, left + 1]));
	await tool.run("text.bold");
	const chosen = (index: number, first: number) => index === first || index === first + 1;
	expect(boldCells(tool)).toEqual(
		[1, 2, 3].map((row) => [1, 2, 3].map((column) => chosen(row, top) && chosen(column, left))),
	);
	expect(textsOf(tool)).toEqual(report.table);
});

test("press.table-select.keys", async () => {
	const values = random("press.table-select.keys");
	const { tool } = await reportInCell(values, 2, values.int(2, 3));
	await tool.run("table.move-cursor", { to: "row-start" });
	expect(cursorCell(tool)).toEqual(cell(2, 1));
	await tool.run("table.move-cursor", { to: "column-end" });
	expect(cursorCell(tool)).toEqual(cell(3, 1));
	await tool.run("table.move-cursor", { to: "row-end" });
	expect(cursorCell(tool)).toEqual(cell(3, 3));
	expectCells(tool, []);
	await tool.run("table.move-cursor", { to: "column-start", extend: true });
	expectCells(tool, block([1, 3], [3, 3]));
});

test("press.table-select.delete-text", async () => {
	const values = random("press.table-select.delete-text");
	const row = values.int(1, 3);
	const { tool, report } = await reportInCell(values, row);
	await tool.run("table.select", { what: "row" });
	await tool.run("text.delete");
	expect(textsOf(tool)).toEqual(
		report.table.map((texts, index) => (index === row - 1 ? ["", "", ""] : texts)),
	);
});

test("press.table-select.across", async () => {
	const report = makeDocument(random("press.table-select.across"));
	const tool = await openFile(report.file);
	const [before, after] = [report.paragraph(10).text, report.paragraph(11).text];
	await select(tool, { paragraph: 10, start: 0, to: 11, end: after.length });
	const rows = report.table.map((row) => row.join("\t"));
	expect(tool.state().selection.text).toBe([before, ...rows, after].join("\n"));
	await tool.run("text.delete");
	expect(tableCount(tool)).toBe(0);
	const kept = report.paragraphs.slice(0, 9).map((paragraph) => paragraph.text);
	expect(textsIn(tool)).toEqual([...kept, ""]);
});

test("press.table-select.missing", async () => {
	const values = random("press.table-select.missing");
	const report = makeDocument(values);
	const chosen = report.word(3, values.int(1, 9));
	const [table, row] = [values.int(2, 9), values.int(4, 9)];
	const tool = await openFile(report.file);
	await selectText(tool, 3, chosen.text);
	const cases: [Record<string, unknown>, string][] = [
		[{ what: "table", table }, `There is no table ${table}.`],
		[{ what: "row", table: 1, row }, `Table 1 has no row ${row}.`],
	];
	for (const [args, problem] of cases) {
		expect(await problemAfter(tool, () => tool.run("table.select", args))).toBe(problem);
		expectSelected(tool, { paragraph: 3, start: chosen.start, end: chosen.end });
	}
});
