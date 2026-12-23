import { expect, test } from "vitest";
import {
	dialogSettings,
	expectFrame,
	expectNear,
	numbers,
	objectNamed,
	objectNames,
	random,
	savePptx,
	slideAt,
	TOLERANCE,
	word,
} from "./support.ts";
import {
	blankWithTable,
	cellAt,
	cellText,
	expectLengths,
	isOn,
	NEW_TABLE,
	paragraphTexts,
	savedRows,
	savedTable,
	shownWidths,
	tableOf,
	typeInCell,
	words,
} from "./support-tables.ts";

test("slides.table-layout.rows", async () => {
	const values = random("slides.table-layout.rows");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const typed = word(values);
	const tool = await blankWithTable();
	await typeInCell(tool, row, column, typed);
	await tool.run("table.insert-row-below");
	await tool.run("table.insert-row-above");
	const table = tableOf(tool);
	expectLengths(table.rows, Array(5).fill(NEW_TABLE.row), "row");
	expectNear(objectNamed(tool, "Table 1").height, 146, TOLERANCE.length, "height");
	const expected = numbers(1, 5).map((each) => (each === row + 1 ? typed : ""));
	expect(numbers(1, 5).map((each) => cellText(cellAt(table, each, column)))).toEqual(expected);
	const { selection } = tool.state();
	expect(selection.editing).toBe("Table 1");
	expect(selection.cell).toEqual({ row: row + 1, column });
});

test("slides.table-layout.columns", async () => {
	const values = random("slides.table-layout.columns");
	const [row, first] = [values.int(1, 3), values.int(1, 2)];
	const typed = word(values);
	const tool = await blankWithTable();
	await typeInCell(tool, row, first + 1, typed);
	await tool.run("table.select-cells", {
		table: "Table 1",
		row,
		column: first,
		toColumn: first + 1,
	});
	await tool.run("table.insert-column-right");
	const table = tableOf(tool);
	expectLengths(table.columns, Array(5).fill(NEW_TABLE.column), "column");
	expectFrame(objectNamed(tool, "Table 1"), { ...NEW_TABLE, width: 1072 });
	const expected = numbers(1, 5).map((each) => (each === first + 1 ? typed : ""));
	expect(numbers(1, 5).map((each) => cellText(cellAt(table, row, each)))).toEqual(expected);
});

test("slides.table-layout.delete", async () => {
	const values = random("slides.table-layout.delete");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.delete-rows");
	expect(tableOf(tool).rows).toHaveLength(2);
	expectNear(objectNamed(tool, "Table 1").height, 58.4, TOLERANCE.length, "height");
	await tool.run("table.delete-columns");
	expect(tableOf(tool).columns).toHaveLength(2);
	expectFrame(objectNamed(tool, "Table 1"), { ...NEW_TABLE, width: 428.8, height: 58.4 });
	await tool.run("table.delete");
	expect(objectNames(slideAt(tool, 1))).not.toContain("Table 1");
});

test("slides.table-layout.merge", async () => {
	const values = random("slides.table-layout.merge");
	const [row, column] = [values.int(1, 3), values.int(1, 2)];
	const [first = "", second = ""] = words(values, 2);
	const tool = await blankWithTable();
	await typeInCell(tool, row, column, first);
	await typeInCell(tool, row, column + 1, second);
	expect(tool.state().disabled).toContain("table.merge-cells");
	await tool.run("table.select-cells", { table: "Table 1", row, column, toColumn: column + 1 });
	await tool.run("table.merge-cells");
	const table = tableOf(tool);
	expect(cellAt(table, row, column).columnSpan).toBe(2);
	expect(paragraphTexts(cellAt(table, row, column).text)).toEqual([first, second]);
	expect(cellAt(table, row, column + 1).merged).toBe(true);
	const cells = savedRows(savedTable(await savePptx(tool)))[row - 1] ?? [];
	expect(cells[column - 1]?.attributes.gridSpan).toBe("2");
	expect(isOn(cells[column]?.attributes.hMerge)).toBe(true);
});

test("slides.table-layout.split", async () => {
	const values = random("slides.table-layout.split");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	expect(await dialogSettings(tool, "table.split-cells")).toMatchObject({ columns: 2, rows: 1 });
	await tool.run("table.split-cells", { columns: 2, rows: 1 });
	const table = tableOf(tool);
	const split = [214.4, 214.4, 214.4];
	split.splice(column - 1, 1, 107.2, 107.2);
	expectLengths(table.columns, split, "grid column");
	for (const each of numbers(1, 3)) {
		const widths = each === row ? split : [214.4, 214.4, 214.4];
		expectLengths(shownWidths(table, each), widths, `row ${each}'s cell`);
	}
	expectNear(objectNamed(tool, "Table 1").width, NEW_TABLE.width, TOLERANCE.length, "width");
});

test("slides.table-layout.settings", async () => {
	const values = random("slides.table-layout.settings");
	const columns = values.pick(numbers(1, 75).filter((each) => each !== 2));
	const rows = values.int(2, 75);
	const tool = await blankWithTable();
	expect(await dialogSettings(tool, "table.split-cells")).toMatchObject({ columns: 2, rows: 1 });
	expect(await dialogSettings(tool, "table.split-cells", { columns, rows })).toMatchObject({
		columns,
		rows,
	});
	expect(tableOf(tool).columns).toHaveLength(3);
});
