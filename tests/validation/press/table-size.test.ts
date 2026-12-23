import { expect, test } from "vitest";
import {
	expectNear,
	find,
	openFile,
	problemAfter,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	word,
	writeDocx,
} from "./support.ts";
import {
	expectAtLeast,
	expectLengths,
	heights,
	placeInCell,
	reportInCell,
	savedPercent,
	sum,
	TEXT_WIDTH,
	THIRD,
	widths,
} from "./support-tables.ts";

test("press.table-size.cell", async () => {
	const values = random("press.table-size.cell");
	const [row, column] = [values.int(1, 3), values.int(1, 3)];
	const { tool } = await reportInCell(values, row, column);
	const [height, width] = [values.int(30, 60), values.int(80, 130)];
	await tool.run("table.cell-size", { height, width });
	expectNear(heights(tool)[row - 1], height, TOLERANCE.length, `row ${row}`);
	const expected = [1, 2, 3].map((each) => (each === column ? width : THIRD));
	for (const each of [1, 2, 3]) expectLengths(widths(tool, each), expected, "column");
	expectNear(tableAt(tool, 1).width, 2 * THIRD + width, TOLERANCE.about, "the table's width");
	expectAtLeast(tableAt(await saveDocx(tool), 1), row, height);
});

test("press.table-size.limit", async () => {
	const values = random("press.table-size.limit");
	const { tool } = await reportInCell(values);
	const before = [widths(tool), heights(tool)];
	const height = values.int(1585, 4000);
	expect(await problemAfter(tool, () => tool.run("table.cell-size", { height }))).toBe(
		"The measurement must be between 0 cm and 55.87 cm.",
	);
	expect([widths(tool), heights(tool)]).toEqual(before);
});

test("press.table-size.contents", async () => {
	const values = random("press.table-size.contents");
	const number = () => String(values.int(10, 99));
	const rows = ["Q1", number(), number()].map((second) => [word(values), second, number()]);
	const name = `${word(values).toLowerCase()}.docx`;
	const tool = await openFile({ name, bytes: writeDocx({ blocks: [{ rows }, word(values)] }) });
	await placeInCell(tool, 1, 1);
	const lines = heights(tool);
	await tool.run("table.autofit", { to: "contents" });
	expect(tableAt(tool, 1).width).toBeLessThan(TEXT_WIDTH / 2);
	const [first = 0, second = 0] = widths(tool);
	expect(first, "column 1's width").toBeGreaterThan(second);
	expectLengths(heights(tool), lines, "one line in row");
	const layout = find(tableAt(await saveDocx(tool), 1).xml, "w:tblPr/w:tblLayout");
	expect(layout?.attributes["w:type"]).not.toBe("fixed");
});

test("press.table-size.window", async () => {
	const values = random("press.table-size.window");
	const { tool } = await reportInCell(values);
	const width = values.int(50, 100);
	await tool.run("table.cell-size", { width });
	expectNear(tableAt(tool, 1).width, 2 * THIRD + width, TOLERANCE.about, "the width before");
	await tool.run("table.autofit", { to: "window" });
	expectNear(tableAt(tool, 1).width, TEXT_WIDTH, TOLERANCE.about, "the table's width");
	await tool.run("layout.orientation", { orientation: "landscape" });
	expectNear(tableAt(tool, 1).width, 697.9, TOLERANCE.about, "the width across the page");
	expect(savedPercent(tableAt(await saveDocx(tool), 1))).toBe(100);
});

test("press.table-size.distribute", async () => {
	const values = random("press.table-size.distribute");
	const { tool } = await reportInCell(values);
	const [height, width] = [values.int(45, 80), values.int(70, 130)];
	await tool.run("table.cell-size", { height, width });
	const [wide, high] = [tableAt(tool, 1).width, sum(heights(tool))];
	await tool.run("table.distribute-columns");
	await tool.run("table.distribute-rows");
	expectLengths(widths(tool), Array(3).fill((2 * THIRD + width) / 3), "column");
	expectLengths(heights(tool), Array(3).fill(high / 3), "row", TOLERANCE.length);
	expectNear(tableAt(tool, 1).width, wide, TOLERANCE.about, "the table's width");
	expectNear(sum(heights(tool)), high, TOLERANCE.about, "the table's height");
});
