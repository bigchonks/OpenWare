import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	find,
	findAll,
	numbers,
	objectNamed,
	openFixture,
	random,
	savePptx,
	TOLERANCE,
	textIn,
} from "./support.ts";
import {
	blankWithTable,
	cellAt,
	cellText,
	emuPoints,
	expectLengths,
	isOn,
	NEW_TABLE,
	savedCellText,
	savedRows,
	savedTable,
	tableOf,
	typeInCell,
	words,
} from "./support-tables.ts";

test("slides.tables.grid", async () => {
	const values = random("slides.tables.grid");
	const [columns, rows] = [values.int(2, 10), values.int(2, 8)];
	const tool = await openFixture("blank.pptx");
	await tool.run("table.insert", { columns, rows });
	const object = objectNamed(tool, "Table 1", 1);
	expect(object.kind).toBe("table");
	expectFrame(object, { ...NEW_TABLE, height: NEW_TABLE.row * rows });
	const table = tableOf(tool);
	expectLengths(table.columns, Array(columns).fill(NEW_TABLE.width / columns), "column");
	expectLengths(table.rows, Array(rows).fill(NEW_TABLE.row), "row");
	expect(table.style).toBe("Medium Style 2 - Accent 1");
	expect(table.options).toMatchObject({ headerRow: true, bandedRows: true });
	const { selection } = tool.state();
	expect(selection.objects).toEqual(["Table 1"]);
	expect(selection.editing).toBe("Table 1");
	expect(selection.cell).toEqual({ row: 1, column: 1 });
});

test("slides.tables.saved", async () => {
	const [first = "", second = ""] = words(random("slides.tables.saved"), 2);
	const tool = await blankWithTable();
	await tool.run("text.type", { text: first });
	await tool.run("table.next-cell");
	await tool.run("text.type", { text: second });
	const table = savedTable(await savePptx(tool));
	const grid = findAll(table, "a:tblGrid/a:gridCol").map((column) => emuPoints(column, "w"));
	expectLengths(grid, [214.4, 214.4, 214.4], "a:gridCol w");
	const rows = findAll(table, "a:tr");
	expectLengths(
		rows.map((row) => emuPoints(row, "h")),
		[29.2, 29.2, 29.2],
		"a:tr h",
	);
	expect(textIn(find(table, "a:tblPr/a:tableStyleId")).trim()).toBe(
		"{5C22544A-7EE6-4342-B048-85BDC9FD1C3A}",
	);
	const properties = find(table, "a:tblPr")?.attributes ?? {};
	expect([isOn(properties.firstRow), isOn(properties.bandRow)]).toEqual([true, true]);
	const cells = savedRows(table)[0] ?? [];
	expect(cells.slice(0, 2).map((cell) => savedCellText(cell).join("\n"))).toEqual([first, second]);
	// Typing in another cell is a change of its own, even with the cursor at the same offset there.
	await tool.run("text.edit", { object: "Table 1", cell: [1, 1], at: 1 });
	await tool.run("text.type", { text: "a" });
	await tool.run("text.edit", { object: "Table 1", cell: [1, 2], at: 2 });
	await tool.run("text.type", { text: "b" });
	await tool.run("edit.undo");
	expect([1, 2].map((column) => cellText(cellAt(tableOf(tool), 1, column)))).toEqual([
		`${first.slice(0, 1)}a${first.slice(1)}`,
		second,
	]);
});

test("slides.tables.dialog", async () => {
	const values = random("slides.tables.dialog");
	const [columns, rows] = [values.int(2, 10), values.int(1, 8)];
	const tool = await openFixture("blank.pptx");
	expect(await dialogSettings(tool, "table.insert")).toMatchObject({ columns: 5, rows: 2 });
	await tool.run("table.insert", { columns, rows });
	const table = tableOf(tool);
	expectLengths(table.columns, Array(columns).fill(NEW_TABLE.width / columns), "column");
	expectLengths(table.rows, Array(rows).fill(NEW_TABLE.row), "row");
	expectFrame(objectNamed(tool, "Table 1", 1), { ...NEW_TABLE, height: NEW_TABLE.row * rows });
});

test("slides.tables.tab", async () => {
	const [kept = "", total = ""] = words(random("slides.tables.tab"), 2);
	const tool = await blankWithTable();
	await typeInCell(tool, 3, 3, kept);
	await tool.run("table.next-cell");
	expectLengths(tableOf(tool).rows, [29.2, 29.2, 29.2, 29.2], "row");
	expectNear(objectNamed(tool, "Table 1").height, 116.8, TOLERANCE.length, "height");
	expect(tool.state().selection.cell).toEqual({ row: 4, column: 1 });
	await tool.run("text.type", { text: total });
	expect(cellText(cellAt(tableOf(tool), 4, 1))).toBe(total);
	await tool.run("table.previous-cell");
	const { selection } = tool.state();
	expect(selection.cell).toEqual({ row: 3, column: 3 });
	expect(selection.text).toEqual({ start: 0, end: kept.length });
});

test("slides.tables.select", async () => {
	const values = random("slides.tables.select");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.select-row");
	expect(tool.state().selection.cells).toEqual(
		numbers(1, 3).map((each) => ({ row, column: each })),
	);
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.select-column");
	expect(tool.state().selection.cells).toEqual(
		numbers(1, 3).map((each) => ({ row: each, column })),
	);
	await tool.run("table.select-table");
	expect(tool.state().selection.cells).toEqual(
		numbers(1, 3).flatMap((each) => numbers(1, 3).map((other) => ({ row: each, column: other }))),
	);
	await tool.run("object.select", { objects: ["Table 1"] });
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["table.select-row", "table.select-column"]),
	);
});

test("slides.tables.settings", async () => {
	const values = random("slides.tables.settings");
	const rows = values.pick(numbers(1, 75).filter((each) => each !== 2));
	const tool = await openFixture("blank.pptx");
	expect(await dialogSettings(tool, "table.insert")).toMatchObject({ columns: 5, rows: 2 });
	expect(await dialogSettings(tool, "table.insert", { columns: 75, rows })).toMatchObject({
		columns: 75,
		rows,
	});
});
