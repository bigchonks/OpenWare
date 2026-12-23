import { expect, test } from "vitest";
import type { SlidesLine } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	expectFrame,
	findAll,
	numbers,
	objectNamed,
	openFixture,
	random,
	savePptx,
} from "./support.ts";
import {
	blankWithTable,
	cellAt,
	cellLine,
	expectLengths,
	NEW_TABLE,
	savedRows,
	savedTable,
	shownWidths,
	tableOf,
} from "./support-tables.ts";

/** A border drawn with the pen as it starts: solid, 1 pt, Text 1. */
const penLine = (line: SlidesLine) => ({
	kind: line.kind,
	width: Math.round(line.width * 10) / 10,
	theme: line.colour?.theme ?? null,
});
const PEN = { kind: "solid", width: 1, theme: "Text 1" };

/** The left edge of a 3 x 3 table's column and the top edge of its row, each from 1. */
const corner = (row: number, column: number) => ({
	x: NEW_TABLE.left + NEW_TABLE.column * (column - 1),
	y: NEW_TABLE.top + NEW_TABLE.row * (row - 1),
});

/** The grid after splitting `column` of a 3 x 3 table in two. */
const splitGrid = (column: number) => {
	const widths = [214.4, 214.4, 214.4];
	widths.splice(column - 1, 1, 107.2, 107.2);
	return widths;
};

test("slides.draw-table.new", async () => {
	const values = random("slides.draw-table.new");
	const [x1, y1] = [values.int(40, 300), values.int(40, 200)];
	const [x2, y2] = [x1 + values.int(100, 500), y1 + values.int(40, 280)];
	const tool = await openFixture("blank.pptx");
	await tool.run("table.draw-table", { on: true });
	await tool.run("table.draw-line", { x1, y1, x2, y2 });
	expectFrame(objectNamed(tool, "Table 1", 1), {
		left: x1,
		top: y1,
		width: x2 - x1,
		height: y2 - y1,
	});
	const table = tableOf(tool);
	expect([table.columns.length, table.rows.length]).toEqual([1, 1]);
	expect(Object.values(cellAt(table, 1, 1).borders).map(penLine)).toEqual(Array(4).fill(PEN));
	expect(tool.state().tableTools.draw).toBe(true);
	const cell = savedRows(savedTable(await savePptx(tool)))[0]?.[0];
	expect(["a:lnL", "a:lnR", "a:lnT", "a:lnB"].map((side) => cellLine(cell, side)?.dash)).toEqual(
		Array(4).fill("solid"),
	);
});

test("slides.draw-table.split", async () => {
	const values = random("slides.draw-table.split");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { x, y } = corner(row, column);
	const middle = x + NEW_TABLE.column / 2;
	const tool = await blankWithTable();
	await tool.run("table.draw-table", { on: true });
	await tool.run("table.draw-line", { x1: middle, y1: y, x2: middle, y2: y + NEW_TABLE.row });
	const table = tableOf(tool);
	const grid = splitGrid(column);
	expectLengths(table.columns, grid, "grid column");
	for (const each of numbers(1, 3)) {
		const widths = each === row ? grid : [214.4, 214.4, 214.4];
		expectLengths(shownWidths(table, each), widths, `row ${each}'s cell`);
	}
	expect(penLine(cellAt(table, row, column).borders.right)).toEqual(PEN);
});

test("slides.draw-table.diagonal", async () => {
	const values = random("slides.draw-table.diagonal");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { x, y } = corner(row, column);
	const tool = await blankWithTable();
	await tool.run("table.draw-table", { on: true });
	await tool.run("table.draw-line", {
		x1: x,
		y1: y,
		x2: x + NEW_TABLE.column,
		y2: y + NEW_TABLE.row,
	});
	const table = savedTable(await savePptx(tool));
	const line = cellLine(savedRows(table)[row - 1]?.[column - 1], "a:lnTlToBr");
	expect([line?.width, line?.dash]).toEqual([12_700, "solid"]);
	expect(["solid tx1", "solid dk1"]).toContain(line?.fill);
	expect(findAll(table, "a:tblGrid/a:gridCol")).toHaveLength(3);
	expect(findAll(table, "a:tr")).toHaveLength(3);
});

test("slides.draw-table.eraser", async () => {
	const values = random("slides.draw-table.eraser");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { x, y } = corner(row, column);
	const middle = x + NEW_TABLE.column / 2;
	const inside = y + values.int(5, 24);
	const tool = await blankWithTable();
	await tool.run("table.draw-table", { on: true });
	await tool.run("table.draw-line", { x1: middle, y1: y, x2: middle, y2: y + NEW_TABLE.row });
	await tool.run("table.eraser", { on: true });
	expect(tool.state().tableTools).toMatchObject({ draw: false, eraser: true });
	await tool.run("table.erase", { x: middle, y: inside });
	const erased = tableOf(tool);
	expectLengths(shownWidths(erased, row), [214.4, 214.4, 214.4], `row ${row}'s cell`);
	await tool.run("table.erase", { x: NEW_TABLE.left, y: inside });
	expect(tableOf(tool)).toEqual(erased);
});

test("slides.draw-table.modes", async () => {
	const tool = await blankWithTable();
	const before = objectNamed(tool, "Table 1");
	const modes = () => {
		const { draw, eraser } = tool.state().tableTools;
		return { draw, eraser };
	};
	await tool.run("table.draw-table");
	expect(modes()).toEqual({ draw: true, eraser: false });
	await tool.run("table.eraser");
	expect(modes()).toEqual({ draw: false, eraser: true });
	await tool.run("table.eraser");
	expect(modes()).toEqual({ draw: false, eraser: false });
	expect(objectNamed(tool, "Table 1")).toEqual(before);
});
