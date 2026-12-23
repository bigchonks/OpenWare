import { expect, test } from "vitest";
import {
	dialogSettings,
	expectNear,
	expectSettings,
	find,
	numberAt,
	paragraphsIn,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	tableTexts,
} from "./support.ts";
import {
	block,
	expectTwips,
	placeInCell,
	reportInCell,
	savedCell,
	savedMargin,
} from "./support-tables.ts";

test("press.table-alignment.align", async () => {
	const values = random("press.table-alignment.align");
	const row = values.int(1, 3);
	const { tool } = await reportInCell(values, row);
	await tool.run("table.select", { what: "row" });
	await tool.run("table.align-cells", { align: "bottom-centre" });
	const docx = await saveDocx(tool);
	for (const place of block([1, 3], [1, 3])) {
		const label = `row ${place.row}, column ${place.column}`;
		const vertical = find(savedCell(docx, place).xml, "w:tcPr/w:vAlign")?.attributes["w:val"];
		const aligned = paragraphsIn(docx, place).map((paragraph) => paragraph.align);
		expect(vertical ?? "top", label).toBe(place.row === row ? "bottom" : "top");
		expect(aligned, label).toEqual([place.row === row ? "centre" : "left"]);
	}
});

test("press.table-alignment.direction", async () => {
	const values = random("press.table-alignment.direction");
	const { tool, report } = await reportInCell(values);
	await tool.run("table.text-direction", { direction: "rotate-90" });
	await placeInCell(tool, 1, 2);
	await tool.run("table.text-direction", { direction: "rotate-270" });
	const table = tableAt(await saveDocx(tool), 1);
	const directions = table.rows[0]?.cells.map(
		(each) => find(each.xml, "w:tcPr/w:textDirection")?.attributes["w:val"] ?? "lrTb",
	);
	expect(directions).toEqual(["tbRl", "btLr", "lrTb"]);
	expect(tableTexts(table)).toEqual(report.table);
});

test("press.table-alignment.margins", async () => {
	const values = random("press.table-alignment.margins");
	const { tool } = await reportInCell(values);
	const [left, top] = [values.int(8, 30), values.int(3, 20)];
	await tool.run("table.options", { left, top });
	await tool.run("table.cell-options", { left: 0 });
	const docx = await saveDocx(tool);
	const margins = find(tableAt(docx, 1).xml, "w:tblPr/w:tblCellMar");
	expectTwips(savedMargin(margins, "left"), left, "the table's left margin");
	expectTwips(savedMargin(margins, "top"), top, "the table's top margin");
	const own = block([1, 3], [1, 3]).map((place) =>
		find(savedCell(docx, place).xml, "w:tcPr/w:tcMar"),
	);
	expect(own.map((each) => each !== undefined)).toEqual(own.map((_, index) => index === 0));
	expectTwips(savedMargin(own[0], "left"), 0, "the cell's left margin");
	expectTwips(savedMargin(own[0], "top") ?? top * 20, top, "the cell's top margin");
});

test("press.table-alignment.spacing", async () => {
	const values = random("press.table-alignment.spacing");
	const { tool } = await reportInCell(values);
	const spacing = 2 * values.int(1, 6);
	const saved = async () =>
		numberAt(find(tableAt(await saveDocx(tool), 1).xml, "w:tblPr/w:tblCellSpacing"), "w:w");
	await tool.run("table.options", { allowSpacing: true, spacing });
	expectTwips(await saved(), spacing / 2, "w:tblCellSpacing");
	await tool.run("table.options", { allowSpacing: false });
	expect((await saved()) ?? 0, "w:tblCellSpacing once it is off").toBe(0);
});

test("press.table-alignment.settings", async () => {
	const { tool } = await reportInCell(random("press.table-alignment.settings"));
	await expectSettings(tool, "press.table-alignment");
	const opened = await dialogSettings(tool, "table.options");
	for (const [side, points] of [
		["top", 0],
		["bottom", 0],
		["left", 5.4],
		["right", 5.4],
	] as const) {
		expectNear(Number(opened[side]), points, TOLERANCE.length, side);
	}
});
