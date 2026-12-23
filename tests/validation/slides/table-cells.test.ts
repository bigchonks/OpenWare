import { expect, test } from "vitest";
import {
	expectFrame,
	expectNear,
	find,
	findAll,
	numberAt,
	numbers,
	objectNamed,
	random,
	savePptx,
	TOLERANCE,
	word,
} from "./support.ts";
import {
	blankWithTable,
	cellAt,
	expectLengths,
	expectNumbers,
	NEW_TABLE,
	savedRows,
	savedTable,
	tableOf,
	typeInCell,
} from "./support-tables.ts";

const EVERY_CELL = numbers(1, 3).flatMap((row) => numbers(1, 3).map((column) => ({ row, column })));

test("slides.table-cells.size", async () => {
	const values = random("slides.table-cells.size");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const [height, width, low] = [values.int(40, 120), values.int(60, 300), values.int(1, 25)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.cell-size", { height });
	await tool.run("table.cell-size", { width });
	const table = tableOf(tool);
	expectNear(table.rows[row - 1], height, TOLERANCE.length, "row height");
	expectNear(table.columns[column - 1], width, TOLERANCE.length, "column width");
	const object = objectNamed(tool, "Table 1");
	expectNear(object.width, 428.8 + width, TOLERANCE.length, "table width");
	expectNear(object.height, 58.4 + height, TOLERANCE.length, "table height");
	await tool.run("table.cell-size", { height: low });
	expectNear(tableOf(tool).rows[row - 1], NEW_TABLE.row, TOLERANCE.length, "lowest row height");
});

test("slides.table-cells.distribute", async () => {
	const values = random("slides.table-cells.distribute");
	const [height, width] = [values.int(40, 120), values.int(60, 300)];
	const tool = await blankWithTable();
	await tool.run("table.cell-size", { height, width });
	const before = objectNamed(tool, "Table 1");
	await tool.run("table.select-table");
	await tool.run("table.distribute-columns");
	await tool.run("table.distribute-rows");
	const table = tableOf(tool);
	expectLengths(table.columns, Array(3).fill((428.8 + width) / 3), "column");
	expectLengths(table.rows, Array(3).fill((58.4 + height) / 3), "row");
	expectFrame(objectNamed(tool, "Table 1"), {
		left: before.left,
		top: before.top,
		width: 428.8 + width,
		height: 58.4 + height,
	});
});

test("slides.table-cells.table-size", async () => {
	const factor = random("slides.table-cells.table-size").int(2, 4);
	const tool = await blankWithTable();
	await tool.run("object.select", { objects: ["Table 1"] });
	await tool.run("table.size", { height: NEW_TABLE.height * factor });
	expectLengths(tableOf(tool).rows, Array(3).fill(NEW_TABLE.row * factor), "row");
	expectNear(objectNamed(tool, "Table 1").width, NEW_TABLE.width, TOLERANCE.length, "width");
	await tool.run("table.size", { lockAspectRatio: true });
	await tool.run("table.size", { width: NEW_TABLE.width / factor });
	const table = tableOf(tool);
	expectLengths(table.columns, Array(3).fill(NEW_TABLE.column / factor), "column");
	expectLengths(table.rows, Array(3).fill(NEW_TABLE.row), "row");
	expectFrame(objectNamed(tool, "Table 1"), { ...NEW_TABLE, width: NEW_TABLE.width / factor });
});

test("slides.table-cells.margins", async () => {
	const values = random("slides.table-cells.margins");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [row, column] });
	await tool.run("table.cell-margins", { margins: "wide" });
	await tool.run("table.cell-margins", { left: 0 });
	const table = tableOf(tool);
	for (const each of EVERY_CELL) {
		const chosen = each.row === row && each.column === column;
		const expected = chosen
			? { left: 0, right: 10.8, top: 10.8, bottom: 10.8 }
			: { left: 7.2, right: 7.2, top: 3.6, bottom: 3.6 };
		expectNumbers(
			cellAt(table, each.row, each.column).margins,
			expected,
			`row ${each.row}, column ${each.column}`,
		);
	}
	const cell = savedRows(savedTable(await savePptx(tool)))[row - 1]?.[column - 1];
	const properties = find(cell, "a:tcPr");
	expect(["marL", "marR", "marT", "marB"].map((side) => numberAt(properties, side))).toEqual([
		0, 137160, 137160, 137160,
	]);
});

test("slides.table-cells.align", async () => {
	const values = random("slides.table-cells.align");
	const row = values.int(1, 3);
	const tool = await blankWithTable();
	await typeInCell(tool, row, 1, word(values));
	await tool.run("table.select-cells", { table: "Table 1", row, column: 1, toColumn: 3 });
	const before = numbers(1, 3).map((column) => cellAt(tableOf(tool), row, column));
	expect(before.map((cell) => [cell.align, cell.vertical])).toEqual(Array(3).fill(["left", "top"]));
	await tool.run("table.align-text", { align: "centre" });
	await tool.run("table.align-vertical", { align: "bottom" });
	const saved = savedRows(savedTable(await savePptx(tool))).map((cells) =>
		cells.map((cell) => [
			findAll(find(cell, "a:txBody"), "a:p")
				.map((paragraph) => find(paragraph, "a:pPr")?.attributes.algn ?? "l")
				.join(" "),
			find(cell, "a:tcPr")?.attributes.anchor ?? "t",
		]),
	);
	expect(saved).toEqual(
		numbers(1, 3).map((each) => Array(3).fill(each === row ? ["ctr", "b"] : ["l", "t"])),
	);
});

test("slides.table-cells.direction", async () => {
	const values = random("slides.table-cells.direction");
	const [first, second] = values.shuffle(EVERY_CELL);
	if (first === undefined || second === undefined) throw new Error("The table has nine cells");
	const tool = await blankWithTable();
	await tool.run("text.edit", { object: "Table 1", cell: [first.row, first.column] });
	await tool.run("table.text-direction", { direction: "rotate-90" });
	await tool.run("text.edit", { object: "Table 1", cell: [second.row, second.column] });
	await tool.run("table.text-direction", { direction: "stacked" });
	const saved = savedRows(savedTable(await savePptx(tool))).map((cells) =>
		cells.map((cell) => find(cell, "a:tcPr")?.attributes.vert ?? null),
	);
	const expected = numbers(1, 3).map((row) =>
		numbers(1, 3).map((column) => {
			if (row === first.row && column === first.column) return "vert";
			return row === second.row && column === second.column ? "wordArtVert" : null;
		}),
	);
	expect(saved).toEqual(expected);
});
