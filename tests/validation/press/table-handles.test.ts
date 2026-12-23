import { expect, test } from "vitest";
import {
	expectNear,
	find,
	numberAt,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	tableTexts,
	textAt,
} from "./support.ts";
import {
	expectAtLeast,
	expectLengths,
	expectTwips,
	heights,
	reportInCell,
	TEXT_WIDTH,
	THIRD,
	widths,
} from "./support-tables.ts";

test("press.table-handles.move", async () => {
	const values = random("press.table-handles.move");
	const { tool, report } = await reportInCell(values, 1, values.int(1, 3));
	const [left, top] = [values.int(40, 130), values.int(400, 600)];
	await tool.run("table.move", { left, top });
	const table = tableAt(tool, 1);
	expectNear(table.left, left, TOLERANCE.length, "the table's left");
	expectNear(table.top, top, TOLERANCE.length, "the table's top");
	expect(table.wrapping).toBe("around");
	const docx = await saveDocx(tool);
	const saved = tableAt(docx, 1);
	const place = find(saved.xml, "w:tblPr/w:tblpPr");
	expect(place?.attributes["w:horzAnchor"]).toBe("page");
	expect(place?.attributes["w:vertAnchor"]).toBe("page");
	expectTwips(numberAt(place, "w:tblpX"), left, "w:tblpX");
	expectTwips(numberAt(place, "w:tblpY"), top, "w:tblpY");
	expect(tableTexts(saved)).toEqual(report.table);
	const kinds = docx.body.map((block) => block.kind);
	expect(kinds.indexOf("table"), "the paragraphs before the table").toBe(10);
	expect(textAt(docx, 11)).toBe(report.paragraph(11).text);
});

test("press.table-handles.size", async () => {
	const values = random("press.table-handles.size");
	const { tool } = await reportInCell(values);
	const [column, row] = [values.int(80, 130), values.int(35, 60)];
	await tool.run("table.size", { width: 3 * column, height: 3 * row });
	const all = [1, 2, 3];
	for (const each of all) {
		expectLengths(widths(tool, each), Array(3).fill(column), "column", TOLERANCE.length);
	}
	expectLengths(heights(tool), Array(3).fill(row), "row", TOLERANCE.length);
	const saved = tableAt(await saveDocx(tool), 1);
	for (const each of all) expectAtLeast(saved, each, row);
});

test("press.table-handles.column-border", async () => {
	const values = random("press.table-handles.column-border");
	const { tool } = await reportInCell(values);
	const [right, left] = [values.int(15, 45), values.int(10, 35)];
	await tool.run("table.move-border", { border: "column", index: 1, by: right });
	expectLengths(widths(tool), [THIRD + right, THIRD - right, THIRD], "column");
	expectNear(tableAt(tool, 1).width, TEXT_WIDTH, TOLERANCE.about, "the table's width");
	await tool.run("table.move-border", { border: "column", index: 2, by: -left, alone: true });
	expectLengths(widths(tool), [THIRD + right, THIRD - right - left, THIRD], "column");
	expectNear(tableAt(tool, 1).width, TEXT_WIDTH - left, TOLERANCE.about, "the table's width");
});

test("press.table-handles.row-border", async () => {
	const values = random("press.table-handles.row-border");
	const { tool } = await reportInCell(values);
	const [height, by] = [values.int(34, 50), values.int(8, 30)];
	await tool.run("table.cell-size", { height });
	await tool.run("table.move-border", { border: "row", index: 1, by });
	expectNear(heights(tool)[0], height + by, TOLERANCE.length, "row 1");
	expectAtLeast(tableAt(await saveDocx(tool), 1), 1, height + by);
	await tool.run("table.move-border", { border: "row", index: 1, by: -200 });
	expect(heights(tool)[0]).toBeGreaterThan(10);
	expect(heights(tool)[0]).toBeLessThan(30);
});
