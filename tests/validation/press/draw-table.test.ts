import { expect, test } from "vitest";
import {
	expectNear,
	newDocument,
	type Press,
	random,
	saveDocx,
	TOLERANCE,
	tableAt,
	tableCount,
	textsIn,
} from "./support.ts";
import {
	block,
	cell,
	described,
	expectLengths,
	heights,
	MARGIN,
	newTable,
	ownLine,
	PLAIN,
	placeInCell,
	reportInCell,
	savedCell,
	shownCell,
	TEXT_WIDTH,
	THIRD,
	textsOf,
	widths,
} from "./support-tables.ts";

const HALF = TEXT_WIDTH / 2;
const ROW = 50;

test("press.draw-table.new", async () => {
	const values = random("press.draw-table.new");
	const [left, top] = [values.int(80, 140), values.int(150, 300)];
	const [width, height] = [values.int(150, 350), values.int(60, 250)];
	const tool = await newDocument();
	await tool.run("table.draw-table");
	await tool.run("table.draw-line", {
		...{ page: 1, x1: left, y1: top },
		...{ x2: left + width, y2: top + height },
	});
	const table = tableAt(tool, 1);
	expect(textsOf(tool)).toEqual([[""]]);
	expectNear(table.left, left, TOLERANCE.length, "the table's left");
	expectNear(table.top, top, TOLERANCE.length, "the table's top");
	expectNear(table.width, width, TOLERANCE.length, "the table's width");
	expectLengths(heights(tool), [height], "row", TOLERANCE.length);
	expect(table.wrapping).toBe("around");
	const { borders } = shownCell(tool, cell(1, 1));
	const sides = [borders.top, borders.bottom, borders.left, borders.right];
	expect(sides.map(described)).toEqual([PLAIN, PLAIN, PLAIN, PLAIN]);
	expect(tool.state().tableTools.drawTable).toBe(true);
});

/** A new document with a 2 x 2 table whose rows are 50 pt high, at the page's top-left margins, and Draw Table on. */
async function drawingInTable(): Promise<Press> {
	const tool = await newTable(2, 2);
	await tool.run("table.select", { what: "table" });
	await tool.run("table.cell-size", { height: ROW });
	await placeInCell(tool, 1, 1);
	await tool.run("table.draw-table", { on: true });
	return tool;
}

test("press.draw-table.split", async () => {
	const first = random("press.draw-table.split").int(60, 160);
	const tool = await drawingInTable();
	const x = MARGIN + first;
	await tool.run("table.draw-line", { page: 1, x1: x, y1: MARGIN, x2: x, y2: MARGIN + ROW });
	expect(tableAt(tool, 1).rows.map((row) => row.cells.length)).toEqual([3, 2]);
	expectLengths(widths(tool), [first, HALF - first, HALF], "row 1's cell");
	expect(described(shownCell(tool, cell(1, 1)).borders.right)).toBe(PLAIN);
	expectLengths(widths(tool, 2), [HALF, HALF], "row 2's cell");
	expectNear(tableAt(tool, 1).width, TEXT_WIDTH, TOLERANCE.about, "the table's width");
	const docx = await saveDocx(tool);
	expect(savedCell(docx, cell(2, 1)).span).toBe(2);
});

test("press.draw-table.diagonal", async () => {
	const values = random("press.draw-table.diagonal");
	const [row, column] = [values.int(1, 2), values.int(1, 2)];
	const tool = await drawingInTable();
	const [x1, y1] = [MARGIN + (column - 1) * HALF, MARGIN + (row - 1) * ROW];
	await tool.run("table.draw-line", { page: 1, x1, y1, x2: x1 + HALF, y2: y1 + ROW });
	const docx = await saveDocx(tool);
	expect(tableAt(docx, 1).rows.map((each) => each.cells.length)).toEqual([2, 2]);
	for (const place of block([1, 2], [1, 2])) {
		const drawn = place.row === row && place.column === column;
		expect(ownLine(savedCell(docx, place), "tl2br")).toEqual(
			drawn ? { val: "single", size: 4, colour: "AUTO" } : null,
		);
	}
});

test("press.draw-table.eraser", async () => {
	const { tool, report } = await reportInCell(random("press.draw-table.eraser"));
	const [head = [], second = []] = report.table;
	await tool.run("table.eraser");
	await tool.run("table.erase", { row: 1, column: 1, side: "right" });
	expect(tableAt(tool, 1).rows.map((row) => row.cells.length)).toEqual([2, 3, 3]);
	expect(textsIn(tool, cell(1, 1))).toEqual(head.slice(0, 2));
	expectLengths(widths(tool), [2 * THIRD, THIRD], "row 1's cell");
	await tool.run("table.erase", { row: 2, column: 1, side: "left" });
	expect(textsOf(tool)[1]).toEqual(second);
	expect(described(shownCell(tool, cell(2, 1)).borders.left)).toBe("none");
	expect(savedCell(await saveDocx(tool), cell(1, 1)).span).toBe(2);
});

/** Which of Draw Table, Eraser and Border Painter are on. */
function modes(tool: Press): boolean[] {
	const { drawTable, eraser, borderPainter } = tool.state().tableTools;
	return [drawTable, eraser, borderPainter];
}

test("press.draw-table.modes", async () => {
	const values = random("press.draw-table.modes");
	const { tool } = await reportInCell(values);
	await tool.run("table.draw-table");
	expect(modes(tool)).toEqual([true, false, false]);
	await tool.run("table.eraser");
	expect(modes(tool)).toEqual([false, true, false]);
	await tool.run("table.border-painter");
	expect(modes(tool)).toEqual([false, false, true]);
	await tool.run("select.none");
	expect(modes(tool)).toEqual([false, false, false]);
	const before = tool.state().body;
	const [x1, y1] = [values.int(80, 200), values.int(550, 600)];
	const line = { page: 1, x1, y1, x2: x1 + 200, y2: y1 + 100 };
	await tool.run("table.draw-line", line).catch(() => undefined);
	expect(tableCount(tool)).toBe(1);
	expect(tool.state().body).toEqual(before);
});
