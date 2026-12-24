import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import type { BlockState } from "../../model/state.ts";
import { tableActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;
type TableState = Extract<BlockState, { kind: "table" }>;

let session: Session;

beforeEach(async () => {
	session = await createSession();
});

function textOf(blocks: readonly BlockState[]): string {
	return blocks
		.map((block) =>
			block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "[table]",
		)
		.join("|");
}

function tables(blocks: readonly BlockState[] = session.state().body): TableState[] {
	return blocks.filter((block) => block.kind === "table");
}

function texts(): string[][] {
	return (tables()[0]?.rows ?? []).map((row) => row.cells.map((cell) => textOf(cell.blocks)));
}

function widths(table = tables()[0]): number[] {
	return (table?.rows[0]?.cells ?? []).map((cell) => cell.width);
}

test("Two tables one after another are parted by a paragraph", async () => {
	await session.run("table.insert");
	await session.run("text.place", { paragraph: 1 });
	await session.run("table.insert");
	expect(textOf(session.state().body)).toBe("[table]||[table]|");
	expect(session.state().selection.cursor?.in).toEqual({ table: 2, row: 1, column: 1 });
	await session.run("edit.undo");
	expect(textOf(session.state().body)).toBe("[table]|");
});

test("A table in a cell shares out the cell's width", async () => {
	await session.run("table.insert", { columns: 2, rows: 1 });
	await session.run("table.insert", { columns: 2, rows: 1 });
	const inner = tables(tables()[0]?.rows[0]?.cells[0]?.blocks)[0];
	expect(widths(inner).reduce((total, each) => total + each)).toBeCloseTo(451.3 / 2 - 10.8, 0);
	expect(session.state().selection.cursor?.in).toEqual({
		...{ table: 1, row: 1, column: 1 },
		in: { table: 1, row: 1, column: 1 },
	});
	await session.run("text.type", { text: "\t" });
	await session.run("text.type", { text: "\t" });
	expect(tables(tables()[0]?.rows[0]?.cells[0]?.blocks)[0]?.rows).toHaveLength(2);
	expect(tables()[0]?.rows).toHaveLength(1);
});

test("Columns are as wide as set, or as what they hold", async () => {
	await session.run("table.insert", { columns: 2, columnWidth: 100 });
	expect(widths()).toEqual([100, 100]);
	session = await createSession();
	await session.run("table.insert", { columns: 2, autofit: "contents" });
	const [empty = 0] = widths();
	expect(empty).toBeLessThan(30);
	await session.run("text.type", { text: "Longer text" });
	const [filled = 0, other] = widths();
	expect(filled).toBeGreaterThan(empty + 20);
	expect(other).toBe(empty);
	await session.run("text.type", { text: " and more".repeat(30) });
	expect(widths().reduce((total, each) => total + each)).toBeCloseTo(451.3, 0);
});

test("A table that fits the window follows the page's width", async () => {
	await session.run("table.insert", { columns: 3, autofit: "window" });
	await session.run("layout.orientation", { orientation: "landscape" });
	expect(tables()[0]?.width).toBeCloseTo(841.9 - 144, 0);
});

test("Remembered dimensions are those the dialog opens with, until a new session", async () => {
	const settings = () => session.run("dialog.settings", { command: "table.insert" });
	await session.run("table.insert", { columns: 4, rows: 6, remember: true });
	expect(await settings()).toMatchObject({ columns: 4, rows: 6, remember: false });
	session = await createSession();
	expect(await settings()).toMatchObject({ columns: 5, rows: 2, columnWidth: "auto" });
});

test("Numbers and widths out of range are problems and insert nothing", async () => {
	const refused = [
		[{ columns: 0 }, "between 1 and 63."],
		[{ rows: 32_768 }, "between 1 and 32767."],
		[{ columns: 63, rows: 32_767 }, "at most 200000 cells."],
		[{ rows: 1.5 }, "between 1 and 32767."],
		[{ columnWidth: 0.5 }, "The measurement must be between 0.02 cm and 55.87 cm."],
		[{ columnWidth: null }, "The measurement must be between"],
		[{ autofit: "wide" }, "autofit must be one of"],
	] as const;
	for (const [args, message] of refused) {
		await expect(session.run("table.insert", args)).rejects.toThrow(message);
	}
	expect(session.state().undo).toEqual([]);
});

test("The first cell keeps the cursor on Shift+Tab, and Tab in the last one is one step to undo", async () => {
	await session.run("table.insert", { columns: 1, rows: 1 });
	await session.run("text.type", { text: "Only" });
	await session.run("table.previous-cell");
	expect(session.state().selection.cursor).toMatchObject({ paragraph: 1, offset: 4 });
	await session.run("table.next-cell");
	expect(texts()).toEqual([["Only"], [""]]);
	expect(session.state().undo[0]).toBe("Insert Row");
	await session.run("edit.undo");
	expect(texts()).toEqual([["Only"]]);
});

test("A tab typed in a cell is one change with the letters round it", async () => {
	await session.run("table.insert", { columns: 1, rows: 1 });
	await session.run("text.type", { text: "a" });
	await session.run("table.type-tab");
	await session.run("text.type", { text: "b" });
	expect(session.state().undo).toHaveLength(2);
	await session.run("edit.repeat");
	expect(texts()).toEqual([["a\tba\tb"]]);
});

test("Down goes to the row below, past the lines of a taller cell beside it", async () => {
	await session.run("table.insert", { columns: 2, rows: 2 });
	await session.run("text.type", { text: "One\nTwo\nThree" });
	await session.run("text.place", { in: { table: 1, row: 1, column: 2 } });
	await session.run("text.move", { to: "line-down" });
	expect(session.state().selection.cursor?.in).toEqual({ table: 1, row: 2, column: 2 });
});

test("While Viewing or with text selected no table goes in, and outside one its commands are disabled", async () => {
	const { disabled } = session.state();
	expect(disabled).toEqual(
		expect.arrayContaining(["table.next-cell", "table.previous-cell", "table.type-tab"]),
	);
	await session.run("text.type", { text: "Plan" });
	await session.run("text.select", { paragraph: 1 });
	const [grid] = tableActions(session, session.state()).insert.submenu ?? [];
	expect(grid?.sizes).toHaveLength(80);
	expect(grid?.sizes?.every((size) => size.disabled)).toBe(true);
	await session.run("text.place", { paragraph: 1 });
	await session.run("table.insert", { columns: 1, rows: 1 });
	expect(session.state().menus).toContain("Table");
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain("table.insert");
	await session.run("table.next-cell");
	expect(texts()).toHaveLength(1);
});
