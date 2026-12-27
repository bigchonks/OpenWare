import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { currentLayout } from "../../model/state.ts";
import { boundsOnPage } from "../../model/turn.ts";
import { findChild } from "../../model/xml.ts";
import { cellAlignmentActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const table = () => currentDocument().body.tables[0];
const savedCell = (row: number, column: number) =>
	table()?.rows[row - 1]?.cells[column - 1]?.element;
const inCell = (row: number, column: number, path: string) =>
	findChild(savedCell(row, column), path)?.attributes["w:val"];
const inTable = (path: string) => findChild(table()?.element, `w:tblPr/${path}`);

const placeIn = (row: number, column: number) =>
	session.run("text.place", { in: { table: 1, row, column } });
const type = (text: string) => session.run("text.type", { text });
const settings = (command: string, typed?: object) =>
	session.run("dialog.settings", { command, settings: typed });

const placedCell = (row: number, column: number) => {
	const found = currentLayout().pages[0]?.cells.find(
		(cell) => cell.row === row && cell.column === column,
	);
	if (found === undefined) throw new Error("There is no such cell");
	return found;
};

/** What the lines of a cell cover of the page. */
function linesOf(row: number, column: number) {
	const story = table()?.rows[row - 1]?.cells[column - 1]?.story;
	const lines = currentLayout().pages[0]?.lines ?? [];
	return lines
		.filter(({ box }) => box.block.story === story)
		.map(({ box: { line, height }, left, top, turn }) =>
			boundsOnPage({ left: left + line.left, top, width: line.width, height }, turn),
		);
}

const widths = () => currentLayout().tables.values().next().value?.frame.columns ?? [];
const heights = () => {
	const [first] = session.state().body;
	return first?.kind === "table" ? first.rows.map(({ height }) => height) : [];
};

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Puts the text of a cell at the bottom right, and back", async () => {
	await type("One");
	await session.run("table.cell-size", { height: 80 });
	await session.run("table.align-cells", { align: "bottom-right" });
	expect(inCell(1, 1, "w:tcPr/w:vAlign")).toBe("bottom");
	const [line] = linesOf(1, 1);
	const cell = placedCell(1, 1);
	expect((line?.left ?? 0) + (line?.width ?? 0)).toBeCloseTo(cell.left + 100 - 5.4, 1);
	expect(line?.top).toBeGreaterThan(cell.top + 40);
	await session.run("table.align-cells", { align: "top-left" });
	expect(inCell(1, 1, "w:tcPr/w:vAlign")).toBeUndefined();
	expect(inCell(1, 1, "w:p/w:pPr/w:jc")).toBeUndefined();
	await session.run("edit.undo");
	expect(inCell(1, 1, "w:p/w:pPr/w:jc")).toBe("right");
});

test("The menu checks the place and the direction that every selected cell has", async () => {
	const checked = () => {
		const [align, direction] = cellAlignmentActions(session, session.state()).menu;
		return [align, direction].map(
			(item) => item?.submenu?.find((each) => each.checked)?.label ?? null,
		);
	};
	expect(checked()).toEqual(["Align Top Left", "Horizontal"]);
	await session.run("table.align-cells", { align: "centre" });
	await session.run("table.text-direction");
	expect(checked()).toEqual(["Align Centre", "Rotate all text 90°"]);
	await session.run("table.select", { what: "row" });
	expect(checked()).toEqual([null, null]);
});

test("Centres the text of cells merged down over all their rows", async () => {
	await session.run("table.select", { table: 1, row: 1, column: 1, toRow: 3, toColumn: 1 });
	await session.run("table.merge-cells");
	await type("One");
	await session.run("table.align-cells", { align: "centre" });
	const [line] = linesOf(1, 1);
	const total = heights().reduce((sum, height) => sum + height, 0);
	const middle = (line?.top ?? 0) + (line?.height ?? 0) / 2;
	expect(middle).toBeGreaterThan(placedCell(2, 2).top);
	expect(middle).toBeLessThan(placedCell(1, 2).top + total * 0.6);
});

test("Turned text keeps to its cell, which gets as high as its longest line", async () => {
	await type("Turned text in a cell");
	const before = heights();
	for (const direction of ["rotate-90", "rotate-270"]) {
		await session.run("table.text-direction", { direction });
		const [line, ...others] = linesOf(1, 1);
		const cell = placedCell(1, 1);
		expect(others).toEqual([]);
		expect(line?.height).toBeGreaterThan(line?.width ?? 0);
		expect(line?.left).toBeGreaterThanOrEqual(cell.left);
		expect(line?.top).toBeGreaterThanOrEqual(cell.top - 0.01);
		expect((line?.top ?? 0) + (line?.height ?? 0)).toBeLessThanOrEqual(
			cell.top + cell.height + 0.01,
		);
		expect(heights()[0]).toBeGreaterThan((before[0] ?? 0) * 2);
	}
	await session.run("table.text-direction");
	expect(heights()).toEqual(before);
});

test("Turned text in cells merged down makes only their last row higher", async () => {
	const [first] = heights();
	await session.run("table.select", { table: 1, row: 1, column: 1, toRow: 2, toColumn: 1 });
	await session.run("table.merge-cells");
	await type("Turned text in merged cells");
	await session.run("table.text-direction", { direction: "rotate-270" });
	expect(linesOf(1, 1)).toHaveLength(1);
	expect(heights()[0]).toBeCloseTo(first ?? 0, 3);
	expect(heights()[1]).toBeGreaterThan(first ?? 0);
});

test("The arrow keys leave turned text for the rows above and below", async () => {
	await placeIn(2, 1);
	await type("Middle");
	await session.run("table.text-direction", { direction: "rotate-90" });
	await session.run("text.move", { to: "line-down" });
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 3, column: 1 });
	await session.run("text.move", { to: "line-up" });
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 1 });
	await session.run("text.move", { to: "line-up" });
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 1, column: 1 });
});

test("Sets the margins of the table, and those of one cell apart from them", async () => {
	await session.run("table.options", { left: 20, top: 10 });
	expect(await settings("table.options")).toMatchObject({ left: 20, top: 10, right: 5.4 });
	await session.run("table.cell-options", { left: 0 });
	expect(await settings("table.cell-options")).toMatchObject({
		...{ sameAsTable: false, left: 0, top: 10 },
	});
	const same = await settings("table.cell-options", { sameAsTable: true });
	expect(same).toMatchObject({ sameAsTable: true, left: 20 });
	await session.run("table.cell-options", { sameAsTable: true });
	expect(findChild(savedCell(1, 1), "w:tcPr/w:tcMar")).toBeUndefined();
	await session.run("table.cell-options", { sameAsTable: false });
	expect(findChild(savedCell(1, 1), "w:tcPr/w:tcMar")?.children).toHaveLength(4);
});

test("Spacing parts the cells from each other and from the table's border", async () => {
	const before = heights();
	await session.run("table.options", { allowSpacing: true, spacing: 6 });
	const { frame } = placedCell(1, 1);
	expect(frame.gaps).toEqual({ top: 3, bottom: 3, left: 3, right: 3 });
	expect(frame.outline.top).not.toBeNull();
	expect(frame.outline.right).toBeNull();
	expect(frame.borders.right).not.toBeNull();
	expect(heights()[0]).toBeCloseTo((before[0] ?? 0) + 6, 3);
	expect(widths()).toEqual([100, 100, 100]);
	await session.run("table.options", { allowSpacing: false });
	expect(inTable("w:tblCellSpacing")).toBeUndefined();
	expect(heights()).toEqual(before);
});

test("A table that resizes to fit widens a column for a long word", async () => {
	await type("Donaudampfschifffahrtsgesellschaft");
	expect(widths()).toEqual([100, 100, 100]);
	await session.run("table.options", { resizeToFit: true });
	const [first = 0, second = 0, third = 0] = widths();
	expect(first).toBeGreaterThan(150);
	expect(first + second + third).toBeCloseTo(300, 3);
	expect(linesOf(1, 1)).toHaveLength(1);
	await session.run("table.options", { resizeToFit: false });
	expect(widths()[0]).toBeCloseTo(first, 0);
});

test("Text that does not wrap widens its column while columns may widen", async () => {
	await type("Several words that wrap in a cell");
	expect(linesOf(1, 1).length).toBeGreaterThan(1);
	await session.run("table.options", { resizeToFit: true });
	await session.run("table.cell-options", { wrapText: false });
	expect(linesOf(1, 1)).toHaveLength(1);
});

test("Fitted text is spread or narrowed to the width of its cell", async () => {
	await session.run("table.cell-options", { fitText: true });
	await type("Ab");
	const room = 100 - 2 * 5.4;
	expect(linesOf(1, 1)[0]?.width).toBeGreaterThanOrEqual(room - 0.01);
	await type(" and many more words than fit here");
	expect(linesOf(1, 1)).toHaveLength(1);
	expect(linesOf(1, 1)[0]?.width).toBeCloseTo(room, 1);
});

test("The largest margins and spacing still lay the table out", async () => {
	await type("Some words in a cell");
	const most = { top: 1584, bottom: 1584, left: 1584, right: 1584 };
	await session.run("table.options", {
		...{ ...most, allowSpacing: true, spacing: 264, resizeToFit: true },
	});
	expect(session.state().pages.length).toBeLessThan(200);
	await session.run("table.text-direction", { direction: "rotate-90" });
	expect(session.state().pages.length).toBeLessThan(200);
});

test("Bad input is a problem and changes nothing", async () => {
	const before = currentDocument();
	const problem = "The measurement must be between 0 cm and 55.87 cm.";
	for (const [command, args, message] of [
		["table.options", { top: 1585 }, problem],
		["table.options", { left: "wide" }, problem],
		["table.options", { spacing: 1e9 }, "The measurement must be between 0 cm and 9.31 cm."],
		["table.cell-options", { right: -1 }, problem],
		["table.cell-options", { fitText: 1 }, "fitText"],
		["table.align-cells", {}, "align"],
		["table.text-direction", { direction: "up" }, "direction"],
	] as const) {
		await expect(session.run(command, args)).rejects.toThrow(message);
	}
	expect(currentDocument()).toBe(before);
});

test("The commands are disabled outside a table", async () => {
	const ids = ["align-cells", "text-direction", "options", "cell-options"];
	const commands = ids.map((id) => `table.${id}`);
	expect(session.state().disabled).not.toEqual(expect.arrayContaining(commands));
	await session.run("text.place", { paragraph: 1 });
	expect(session.state().disabled).toEqual(expect.arrayContaining(commands));
	await expect(settings("table.options")).rejects.toThrow("Put the cursor in a table first.");
});
