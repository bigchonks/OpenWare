import { expect, test } from "vitest";
import {
	descendants,
	find,
	problemAfter,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	word,
} from "./support.ts";
import {
	bordersOf,
	cell,
	expectLengths,
	fillOf,
	newTable,
	ownFill,
	ownFills,
	reportInCell,
	savedCell,
	savedLook,
	shownCell,
	textsOf,
	widths,
} from "./support-tables.ts";

const NO_FILLS = Array.from({ length: 3 }, () => [null, null, null]);

test("press.table-design.style", async () => {
	const accent = random("press.table-design.style").int(1, 6);
	const tool = await newTable(3, 3);
	await tool.run("table.style", { style: `Grid Table 4 - Accent ${accent}` });
	const docx = await saveDocx(tool);
	const id = `GridTable4-Accent${accent}`;
	expect(tableAt(docx, 1).styleId).toBe(id);
	const style = docx.styles.find((each) => each.id === id);
	expect(style?.type).toBe("table");
	expect(style?.name).toBe(`Grid Table 4 Accent ${accent}`);
	const header = descendants(style?.xml, "w:tblStylePr").find(
		(part) => part.attributes["w:type"] === "firstRow",
	);
	expect(fillOf(find(header, "w:tcPr/w:shd"))).toBe(`accent${accent}`);
});

test("press.table-design.options", async () => {
	const tool = await newTable(3, 3);
	const before = { headerRow: true, bandedRows: true, firstColumn: true };
	const off = { totalRow: false, lastColumn: false, bandedColumns: false };
	expect(tableAt(tool, 1).options).toEqual({ ...before, ...off });
	await tool.run("table.header-row", { on: false });
	await tool.run("table.total-row", { on: true });
	expect(savedLook(tableAt(await saveDocx(tool), 1))).toEqual({
		"w:firstRow": false,
		"w:lastRow": true,
		"w:firstColumn": true,
		"w:lastColumn": false,
		"w:noHBand": false,
		"w:noVBand": true,
	});
});

test("press.table-design.clear", async () => {
	const { tool, report } = await reportInCell(random("press.table-design.clear"));
	const before = widths(tool);
	await tool.run("table.clear-style");
	expect(tableAt(tool, 1).style).toBe("Table Normal");
	expect(new Set(Object.values(bordersOf(tool)))).toEqual(new Set(["none"]));
	expect(textsOf(tool)).toEqual(report.table);
	expectLengths(widths(tool), before, "column", TOLERANCE.length);
	await tool.run("edit.undo");
	expect(tableAt(tool, 1).style).toBe("Table Grid");
});

test("press.table-design.shading", async () => {
	const values = random("press.table-design.shading");
	const [row, accent] = [values.int(1, 3), values.int(1, 6)];
	const { tool } = await reportInCell(values, row);
	await tool.run("table.select", { what: "row" });
	await tool.run("table.shading", { colour: `Accent ${accent}` });
	expect(ownFills(tableAt(await saveDocx(tool), 1))).toEqual(
		NO_FILLS.map((fills, index) =>
			index === row - 1 ? fills.map(() => `accent${accent}`) : fills,
		),
	);
	await tool.run("table.shading", { colour: "none" });
	expect(ownFills(tableAt(await saveDocx(tool), 1))).toEqual(NO_FILLS);
});

test("press.table-design.keep", async () => {
	const { tool } = await reportInCell(random("press.table-design.keep"));
	const style = "List Table 3";
	await tool.run("table.shading", { colour: "Yellow" });
	await tool.run("table.style", { style });
	expect(shownCell(tool, cell(1, 1)).fill?.hex).toBe("#FFFF00");
	expect(tableAt(tool, 1).style).toBe(style);
	await tool.run("table.style", { style, clearFormatting: true });
	expect(tableAt(tool, 1).style).toBe(style);
	expect(ownFill(savedCell(await saveDocx(tool), cell(1, 1)))).toBeNull();
});

test("press.table-design.unknown", async () => {
	const values = random("press.table-design.unknown");
	const { tool } = await reportInCell(values);
	const style = values.pick([`Grid Table ${values.int(8, 99)}`, word(values)]);
	expect(await problemAfter(tool, () => tool.run("table.style", { style }))).toBe(
		`There is no table style named ${style}.`,
	);
	expect(tableAt(tool, 1).style).toBe("Table Grid");
});
