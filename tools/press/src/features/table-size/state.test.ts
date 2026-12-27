import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import { childrenNamed, findChild } from "../../model/xml.ts";
import { tableSizeActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

function table() {
	const [first] = session.state().body;
	if (first?.kind !== "table") throw new Error("There is no table");
	return first;
}

const heights = () => table().rows.map(({ height }) => height);
const widths = (row = 0) => table().rows[row]?.cells.map(({ width }) => Math.round(width)) ?? [];
const saved = () => currentDocument().body.tables[0]?.element;

const placeIn = (row: number, column: number) =>
	session.run("text.place", { in: { table: 1, row, column } });

const selectFrom = (from: readonly [number, number], to: readonly [number, number]) =>
	session.run("table.select", {
		...{ table: 1, row: from[0], column: from[1] },
		...{ toRow: to[0], toColumn: to[1] },
	});

const dialog = () => session.run("dialog.settings", { command: "table.cell-size" });

/** The item of the AutoFit menu that is checked. */
function checked(): string[] {
	const [, autofit] = tableSizeActions(session, session.state()).menu;
	return (autofit?.submenu ?? []).filter((item) => item.checked).map(({ label }) => label);
}

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Sets the height and the width of the selected cells as one step", async () => {
	await selectFrom([1, 1], [2, 2]);
	await session.run("table.cell-size", { height: 40, width: 60 });
	expect(widths(2)).toEqual([60, 60, 100]);
	expect(heights().slice(0, 2)).toEqual([40, 40]);
	expect(heights()[2]).toBeLessThan(40);
	expect(session.state().selection.cells).toHaveLength(4);
	await session.run("edit.undo");
	expect(widths()).toEqual([100, 100, 100]);
});

test("A height of 0 leaves the row to its text", async () => {
	const before = heights();
	await session.run("table.cell-size", { height: 50 });
	await session.run("table.cell-size", { height: 0 });
	expect(heights()).toEqual(before);
	expect(findChild(saved(), "w:tr/w:trPr")).toBeUndefined();
});

test("The dialog opens with the cursor's sizes, blank where the selected ones differ", async () => {
	await session.run("table.cell-size", { height: 50, width: 80 });
	expect(await dialog()).toEqual({ height: 50, width: 80 });
	await selectFrom([1, 1], [2, 2]);
	expect(await dialog()).toEqual({ height: null, width: null });
});

test("A cell across two columns gets the width that they share", async () => {
	await selectFrom([1, 1], [1, 2]);
	await session.run("table.merge-cells");
	await session.run("table.cell-size", { width: 120 });
	expect(widths()).toEqual([120, 100]);
	expect(widths(1)).toEqual([60, 60, 100]);
});

test("Setting a width keeps the other columns of a table that fitted its contents", async () => {
	await session.run("table.autofit", { to: "contents" });
	const [, second] = widths();
	await session.run("table.cell-size", { width: 90 });
	expect(widths()).toEqual([90, second, second]);
	expect(checked()).toEqual(["Fixed Column Width"]);
});

test("A table that fits its contents follows typing, and a fixed one does not", async () => {
	await session.run("table.autofit", { to: "contents" });
	expect(checked()).toEqual(["AutoFit Contents"]);
	const [before = 0] = widths();
	await session.run("text.type", { text: "longer" });
	const [after = 0] = widths();
	expect(after).toBeGreaterThan(before);
	await session.run("table.autofit", { to: "fixed" });
	await session.run("text.type", { text: " still" });
	expect(widths()[0]).toBe(after);
});

test("A table that fits the window goes on doing so with its columns distributed", async () => {
	await session.run("table.cell-size", { width: 50 });
	await session.run("table.autofit", { to: "window" });
	expect(checked()).toEqual(["AutoFit Window"]);
	await session.run("table.distribute-columns");
	expect(widths()).toEqual([150, 150, 150]);
	expect(checked()).toEqual(["AutoFit Window"]);
	const cells = childrenNamed(findChild(saved(), "w:tr"), "w:tc");
	const types = cells.map((cell) => findChild(cell, "w:tcPr/w:tcW")?.attributes["w:type"]);
	expect(types).toEqual(["pct", "pct", "pct"]);
});

test("Distributes the selected rows and columns alone", async () => {
	await session.run("table.cell-size", { height: 90, width: 40 });
	await selectFrom([1, 1], [2, 2]);
	const [first = 0, second = 0, third = 0] = heights();
	await session.run("table.distribute-rows");
	await session.run("table.distribute-columns");
	expect(widths()).toEqual([70, 70, 100]);
	const [top = 0, middle = 0, bottom] = heights();
	expect(top).toBe(middle);
	expect(top).toBeCloseTo((first + second) / 2, 0);
	expect(bottom).toBe(third);
});

test("Distributed rows are all as high as the text of the highest needs", async () => {
	await session.run("text.type", { text: "word ".repeat(60) });
	const [highest = 0] = heights();
	await session.run("table.distribute-rows");
	for (const height of heights()) expect(height).toBeCloseTo(highest, 0);
});

test("Takes no size out of range and no unknown way to fit", async () => {
	const before = [heights(), widths()];
	const wrong = [{ height: -1 }, { height: "40" }, { width: 0 }, { width: 1e9 }, { width: null }];
	for (const args of wrong) {
		await expect(session.run("table.cell-size", args)).rejects.toThrow(/^The measurement/);
	}
	await expect(session.run("table.autofit", {})).rejects.toThrow();
	await expect(session.run("table.autofit", { to: "page" })).rejects.toThrow();
	expect([heights(), widths()]).toEqual(before);
});

test("Is disabled outside a table", async () => {
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(session.state().disabled).toEqual(
		expect.arrayContaining(["table.cell-size", "table.autofit", "table.distribute-rows"]),
	);
	expect(await dialog()).toEqual({ height: null, width: null });
	expect(await placeIn(1, 1)).toBeUndefined();
	expect(session.state().disabled).not.toContain("table.cell-size");
});
