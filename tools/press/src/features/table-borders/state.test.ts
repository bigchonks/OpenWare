import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { borderStrokes } from "../../model/border-strokes.ts";
import { shownLayout } from "../../model/shown-layout.ts";
import { tableBorderActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

let session: Session;

const cell = (row: number, column: number) => {
	const [table] = session.state().body;
	if (table?.kind !== "table") throw new Error("There is no table");
	return table.rows[row - 1]?.cells[column - 1];
};
const styleAt = (row: number, column: number, side: "top" | "bottom" | "left" | "right") =>
	cell(row, column)?.borders[side]?.style;
const menu = (label: string) =>
	tableBorderActions(session, session.state())
		.menu.find((each) => each.label === label)
		?.submenu?.flatMap((each) => each.drawn ?? [each]) ?? [];

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Draws borders in the pen's look before it takes them away", async () => {
	await session.run("table.pen-style", { style: "Dotted" });
	await session.run("table.borders", { border: "all" });
	expect(styleAt(1, 1, "right")).toBe("Dotted");
	expect(styleAt(1, 2, "left")).toBe("Dotted");
	await session.run("table.borders", { border: "all" });
	expect(styleAt(1, 1, "right")).toBeUndefined();
	await session.run("table.borders", { border: "all", on: false });
	expect(styleAt(1, 1, "top")).toBeUndefined();
});

test("Paints down a column past a merged cell, and undoes that at once", async () => {
	await session.run("table.select", { what: "cell", row: 1, column: 1, toRow: 2, toColumn: 1 });
	await session.run("table.merge-cells");
	await session.run("table.pen-style", { style: "Double solid lines" });
	await session.run("table.paint-border", { row: 1, column: 1, side: "right", count: 2 });
	expect([1, 2, 3].map((row) => styleAt(row, 2, "left"))).toEqual(
		Array.from({ length: 3 }, () => "Double solid lines"),
	);
	await session.run("edit.undo");
	expect(styleAt(3, 2, "left")).toBe("Single solid line");
});

test("Refuses more cells than there are and paints nothing", async () => {
	await session.run("table.border-painter", { on: true });
	const before = session.state().undo;
	const run = { row: 1, column: 2, side: "bottom" };
	await expect(session.run("table.paint-border", { ...run, count: 3 })).rejects.toThrow(
		"count must be a whole number from 1 to 2.",
	);
	await expect(session.run("table.paint-border", { ...run, count: 1e12 })).rejects.toThrow();
	expect(session.state().undo).toEqual(before);
});

test("Takes borders away with a pen of No Border", async () => {
	await session.run("table.pen-style", { style: "No Border" });
	await session.run("table.paint-border", { row: 2, column: 2, side: "top" });
	expect(styleAt(1, 2, "bottom")).toBeUndefined();
	expect(styleAt(1, 1, "bottom")).toBe("Single solid line");
});

test("Turns the painter off once the cursor has left the table", async () => {
	await session.run("table.border-painter");
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(session.state().disabled).toContain("table.border-painter");
	await session.run("table.border-painter", { on: false });
	expect(session.state().tableTools.borderPainter).toBe(false);
});

test("Marks the pen's look in the menus and draws each line of the gallery", async () => {
	const name = "Double solid lines, 1/2 pt, Accent 3";
	await session.run("table.border-style", { style: name });
	const gallery = menu("Border Styles").filter(({ sketch }) => sketch !== undefined);
	expect(gallery).toHaveLength(28);
	expect(gallery.filter(({ checked }) => checked).map(({ label }) => label)).toEqual([name]);
	const styles = menu("Pen Style").filter(({ checked }) => checked);
	expect(styles.map(({ label }) => label)).toEqual(["Double solid lines"]);
});

test("Draws an uneven line that two cells share the same way from both", async () => {
	await session.run("table.border-style", { style: "Thick-thin small gap, 3 pt, Accent 2" });
	await session.run("table.paint-border", { row: 1, column: 1, side: "right" });
	const { cells } = shownLayout().pages[0] ?? { cells: [] };
	const area = { left: 0, top: 0, width: 100, height: 20 };
	const linesAt = (column: number, side: "left" | "right") => {
		const placed = cells.find((each) => each.row === 1 && each.column === column);
		const strokes = borderStrokes(area, { [side]: placed?.frame.borders[side] });
		return strokes.map(({ path, width }) => {
			const across = Number(/^M(\S+)/.exec(path)?.[1]) - (side === "right" ? area.width : 0);
			return { across, width };
		});
	};
	const byPlace = (one: { across: number }, other: { across: number }) => one.across - other.across;
	expect(linesAt(1, "right").sort(byPlace)).toEqual(linesAt(2, "left").sort(byPlace));
});
