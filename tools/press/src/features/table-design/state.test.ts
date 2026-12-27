import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentDocument } from "../../model/document.ts";
import type { MenuAction } from "../../model/menu-action.ts";
import { pageLayout } from "../../model/shown-layout.ts";
import { findChild } from "../../model/xml.ts";
import { tableDesignActions } from "./state.ts";

type Session = Awaited<ReturnType<typeof createSession>>;

const ACCENT = "Grid Table 4 - Accent 1";

let session: Session;

const table = () => {
	const [first] = session.state().body;
	if (first?.kind !== "table") throw new Error("There is no table");
	return first;
};
const cell = (row: number, column: number) => table().rows[row - 1]?.cells[column - 1];
const savedCell = () => currentDocument().body.tables[0]?.rows[0]?.cells[0]?.element;
const menu = () => tableDesignActions(session, session.state()).menu;
const submenu = (label: string) => menu().find((each) => each.label === label)?.submenu ?? [];
const gallery = () => submenu("Table Styles").flatMap(({ drawn }) => drawn ?? []);

function styleItem(label: string): MenuAction {
	const found = gallery().find((each) => each.label === label);
	if (found === undefined) throw new Error(`There is no style ${label}`);
	return found;
}

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Fills the header row and the bands of a style, and stops when they are turned off", async () => {
	await session.run("table.style", { style: ACCENT });
	const [header, band, plain] = [1, 2, 3].map((row) => cell(row, 2)?.fill?.hex);
	expect(new Set([header, band, plain]).size).toBe(3);
	await session.run("table.header-row", { on: false });
	expect(cell(1, 2)?.fill?.hex).toBe(band);
	await session.run("table.banded-rows");
	expect(cell(1, 2)?.fill?.hex).toBe(plain);
});

test("Makes no undo step for an option that is already so", async () => {
	await session.run("table.total-row", { on: false });
	expect(table().options.totalRow).toBe(false);
	await session.run("table.total-row", { on: true });
	await session.run("table.total-row", { on: true });
	await session.run("edit.undo");
	expect(table().options.totalRow).toBe(false);
});

test("Says that there is no such style and changes nothing", async () => {
	const before = currentDocument();
	await expect(session.run("table.style", { style: "Grid Table 99" })).rejects.toThrow(
		"There is no table style named Grid Table 99.",
	);
	await expect(session.run("table.shading", { colour: "Nothing Like It" })).rejects.toThrow();
	await expect(session.run("table.style", {})).rejects.toThrow();
	await expect(session.run("table.header-row", { on: "yes" })).rejects.toThrow();
	expect(currentDocument()).toBe(before);
});

test("Clears the style and keeps the text", async () => {
	await session.run("text.type", { text: "Quarter" });
	await session.run("table.style", { style: ACCENT });
	await session.run("table.clear-style");
	expect(table().style).toBe("Table Normal");
	expect(cell(1, 1)?.fill).toBeNull();
	const cleared = currentDocument();
	await session.run("table.clear-style");
	expect(currentDocument()).toBe(cleared);
});

test("Takes the shading of a cell away with none, which leaves the fill of the style", async () => {
	await session.run("table.style", { style: ACCENT });
	const styled = cell(1, 1)?.fill?.hex;
	await session.run("table.shading", { colour: "Yellow" });
	expect(cell(1, 1)?.fill?.hex).toBe("#FFFF00");
	await session.run("table.shading", { colour: "none" });
	expect(cell(1, 1)?.fill?.hex).toBe(styled);
	expect(findChild(savedCell(), "w:tcPr/w:shd")).toBeUndefined();
});

test("Is unavailable outside a table", async () => {
	await session.run("text.place", { paragraph: 1 });
	const { disabled } = session.state();
	for (const command of ["table.style", "table.clear-style", "table.shading", "table.header-row"])
		expect(disabled).toContain(command);
	expect(menu().every((each) => each.disabled)).toBe(true);
});

test("Lists every style with the table's own checked, each drawn in its own way", async () => {
	await session.run("table.style", { style: ACCENT });
	expect(gallery()).toHaveLength(105);
	expect(gallery().filter(({ checked }) => checked)).toMatchObject([{ label: ACCENT }]);
	const drawings = gallery().map(({ sketch }) => JSON.stringify(sketch?.marks));
	expect(new Set(drawings).size).toBe(drawings.length);
});

test("Shows a style on the table while it is pointed at and keeps nothing of it", async () => {
	const before = currentDocument();
	const item = styleItem(ACCENT);
	item.preview?.(true);
	await expect.poll(() => pageLayout().document).not.toBe(before);
	expect(currentDocument()).toBe(before);
	item.preview?.(false);
	expect(pageLayout().document).toBe(before);
});

test("Offers what a style can be applied with and what comes later on a right-click", () => {
	expect(styleItem("Grid Table 1 Light").others?.map(({ label }) => label)).toEqual([
		"Apply (and Clear Formatting)",
		"Apply and Maintain Formatting",
		"New Table Style",
		"Modify Table Style",
		"Delete Table Style",
		"Set as Default",
	]);
});
