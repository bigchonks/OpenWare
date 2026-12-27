import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import type { Arguments } from "../../model/command.ts";
import { currentDocument, problem } from "../../model/document.ts";
import { currentLayout } from "../../model/state.ts";
import { findChild } from "../../model/xml.ts";
import { canRepeat, hasNext, tablePropertiesAction, turnToNext } from "./state.ts";

/** The width of a new document's page, which is an A4 one. */
const PAGE_WIDTH = 595.3;

let session: Awaited<ReturnType<typeof createSession>>;

const table = () => currentDocument().body.tables[0];
const inTable = (path: string) => findChild(table()?.element, `w:tblPr/${path}`)?.attributes;
const inRow = (row: number, path: string) =>
	findChild(table()?.rows[row - 1]?.element, `w:trPr/${path}`)?.attributes;
const inCell = (row: number, column: number, path: string) =>
	findChild(table()?.rows[row - 1]?.cells[column - 1]?.element, `w:tcPr/${path}`)?.attributes;
const drawn = () => {
	const [first] = session.state().body;
	if (first?.kind !== "table") throw new Error("The document starts with no table");
	return first;
};
const columns = () => currentLayout().tables.values().next().value?.frame.columns ?? [];

const set = (properties: Arguments) => session.run("table.properties", properties);
const place = (position: Arguments) => session.run("table.positioning", position);
const placeIn = (row: number, column: number) =>
	session.run("text.place", { in: { table: 1, row, column } });
const shown = (command: string, typed?: object) =>
	session.run("dialog.settings", { command, settings: typed });

beforeEach(async () => {
	session = await createSession();
	await session.run("table.insert", { columns: 3, rows: 3, columnWidth: 100 });
});

test("Sets the width of a table in points, as a share and back to none", async () => {
	await set({ preferredWidth: 150 });
	expect(drawn().width).toBeCloseTo(150, 1);
	expect(inTable("w:tblW")).toEqual({ "w:w": "3000", "w:type": "dxa" });
	await set({ preferredWidth: "50%" });
	expect(drawn().width).toBeCloseTo(PAGE_WIDTH / 2 - 72, 0);
	expect(inTable("w:tblW")).toEqual({ "w:w": "2500", "w:type": "pct" });
	await set({ preferredWidth: "none" });
	expect(inTable("w:tblW")).toEqual({ "w:w": "0", "w:type": "auto" });
	await session.run("edit.undo");
	expect(await shown("table.properties")).toMatchObject({ preferredWidth: "50%" });
});

test("Aligns a table, and moves one at the left in", async () => {
	const { left } = drawn();
	await set({ indent: 36 });
	expect(drawn().left).toBeCloseTo(left + 36, 1);
	await set({ alignment: "right" });
	expect(drawn().left + 300).toBeCloseTo(PAGE_WIDTH - 72, 0);
	expect(inTable("w:jc")).toEqual({ "w:val": "right" });
});

test("Text goes round a table where it is aligned, until it no longer does", async () => {
	await set({ alignment: "centre", wrapping: "around" });
	expect(drawn().wrapping).toBe("around");
	expect(inTable("w:tblpPr")).toMatchObject({ "w:tblpXSpec": "center", "w:vertAnchor": "text" });
	await set({ alignment: "right" });
	expect(inTable("w:tblpPr")).toMatchObject({ "w:tblpXSpec": "right" });
	await place({ allowOverlap: false });
	expect(inTable("w:tblOverlap")).toEqual({ "w:val": "never" });
	await set({ wrapping: "none" });
	expect(drawn().wrapping).toBe("none");
	expect(inTable("w:tblpPr")).toBeUndefined();
	expect(inTable("w:tblOverlap")).toBeUndefined();
});

test("Places a table by a length and by a side", async () => {
	await place({ left: 100, horizontalFrom: "page", vertical: 200, verticalFrom: "page" });
	expect(drawn().left).toBeCloseTo(100, 0);
	expect(drawn().top).toBeCloseTo(200, 0);
	expect(await shown("table.positioning")).toMatchObject({
		horizontal: null,
		left: 100,
		vertical: 200,
		moveWithText: false,
	});
	await place({ horizontal: "right", horizontalFrom: "margin", verticalAlign: "bottom" });
	expect(drawn().left + 300).toBeCloseTo(PAGE_WIDTH - 72, 0);
	expect(inTable("w:tblpPr")).toMatchObject({ "w:tblpXSpec": "right", "w:tblpYSpec": "bottom" });
	await place({ moveWithText: true });
	expect(await shown("table.positioning")).toMatchObject({
		vertical: 0,
		verticalAlign: null,
		verticalFrom: "paragraph",
	});
});

test("A table that no longer moves with the text stays where it is", async () => {
	await place({ vertical: 30 });
	const { top } = drawn();
	await place({ moveWithText: false });
	expect(drawn().top).toBeCloseTo(top, 0);
	expect(inTable("w:tblpPr")).toMatchObject({ "w:vertAnchor": "page" });
});

test("Takes no side of a paragraph, nor a place on the page that moves with the text", async () => {
	const before = currentDocument();
	await expect(place({ verticalAlign: "top" })).rejects.toThrow("Only relative to the margin");
	await expect(place({ verticalFrom: "page", moveWithText: true })).rejects.toThrow(
		"relative to its paragraph",
	);
	expect(currentDocument()).toBe(before);
});

test("Sets the height of rows and what they do where a page ends", async () => {
	await placeIn(2, 1);
	await set({ rowHeight: 80, heightRule: "exactly", breakAcrossPages: false });
	expect(drawn().rows.map(({ height }) => Math.round(height))[1]).toBe(80);
	expect(inRow(2, "w:trHeight")).toEqual({ "w:val": "1600", "w:hRule": "exact" });
	expect(inRow(2, "w:cantSplit")).toBeDefined();
	expect(inRow(1, "w:trHeight")).toBeUndefined();
	await set({ heightRule: "at-least" });
	expect(inRow(2, "w:trHeight")).toEqual({ "w:val": "1600" });
	await set({ rowHeight: "none", breakAcrossPages: true });
	expect(inRow(2, "w:trHeight")).toBeUndefined();
	expect(inRow(2, "w:cantSplit")).toBeUndefined();
});

test("Only row 1 and those selected with it repeat", async () => {
	await placeIn(2, 1);
	expect(canRepeat()).toBe(false);
	await expect(set({ repeatHeader: true })).rejects.toThrow("Only row 1");
	await session.run("table.select", { what: "row", row: 1, column: 1, toRow: 2 });
	expect(canRepeat()).toBe(true);
	await set({ repeatHeader: true });
	expect([1, 2, 3].map((row) => inRow(row, "w:tblHeader") !== undefined)).toEqual([
		true,
		true,
		false,
	]);
});

test("Sets the width of a column, which the others make room for only in a table with a share", async () => {
	await placeIn(1, 2);
	await set({ columnWidth: 60 });
	expect(columns().map(Math.round)).toEqual([100, 60, 100]);
	expect(inCell(3, 2, "w:tcW")).toEqual({ "w:w": "1200", "w:type": "dxa" });
	await set({ preferredWidth: "50%" });
	const { width } = drawn();
	await set({ columnWidth: "50%" });
	expect(columns()[1]).toBeCloseTo(width / 2, 0);
	expect(drawn().width).toBeCloseTo(width, 0);
	expect(inCell(1, 2, "w:tcW")).toEqual({ "w:w": "2500", "w:type": "pct" });
});

test("Sets the width and the anchor of a cell alone", async () => {
	await set({ cellWidth: 70, verticalAlign: "bottom" });
	expect(inCell(1, 1, "w:tcW")).toEqual({ "w:w": "1400", "w:type": "dxa" });
	expect(inCell(1, 1, "w:vAlign")).toEqual({ "w:val": "bottom" });
	expect(inCell(2, 1, "w:vAlign")).toBeUndefined();
	expect(await shown("table.properties")).toMatchObject({ verticalAlign: "bottom", cellWidth: 70 });
});

test("Sets the alternative text, which is a name on one line and a description", async () => {
	await set({ title: "Sales\nby region", description: "One\nTwo\u0001" });
	expect(inTable("w:tblCaption")).toEqual({ "w:val": "Sales by region" });
	expect(inTable("w:tblDescription")).toEqual({ "w:val": "One\nTwo" });
	await set({ title: "", description: "" });
	expect(inTable("w:tblCaption")).toBeUndefined();
	expect(inTable("w:tblDescription")).toBeUndefined();
});

test("Refuses widths that a table cannot have, and changes nothing", async () => {
	const before = currentDocument();
	for (const width of ["0%", "601%", "fifty", -5, Number.NaN, 1e9, {}, null]) {
		await expect(set({ preferredWidth: width })).rejects.toThrow();
		await expect(set({ columnWidth: width })).rejects.toThrow();
	}
	await expect(set({ preferredWidth: "601%" })).rejects.toThrow("from 1% to 600%");
	expect(currentDocument()).toBe(before);
	await set({});
	expect(currentDocument()).toBe(before);
});

test("Goes from row to row and from column to column, setting what is typed", async () => {
	expect([hasNext("row", -1), hasNext("row", 1)]).toEqual([false, true]);
	expect(await turnToNext(session, { rowHeight: 50 }, { line: "row", step: 1 })).toBe(true);
	expect(inRow(1, "w:trHeight")).toEqual({ "w:val": "1000" });
	expect(session.state().selection.cells.map(({ row }) => row)).toEqual([2, 2, 2]);
	expect(canRepeat()).toBe(false);
	expect(await turnToNext(session, { rowHeight: -1 }, { line: "row", step: 1 })).toBe(false);
	expect(problem()).toContain("measurement");
	await turnToNext(session, {}, { line: "row", step: 1 });
	expect(hasNext("row", 1)).toBe(false);
	await placeIn(1, 2);
	await turnToNext(session, { columnWidth: 50 }, { line: "column", step: 1 });
	expect(columns().map(Math.round)).toEqual([100, 50, 100]);
	expect([hasNext("column", -1), hasNext("column", 1)]).toEqual([true, false]);
});

test("Is off outside tables", async () => {
	expect(tablePropertiesAction(session.state()).disabled).toBe(false);
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(tablePropertiesAction(session.state()).disabled).toBe(true);
	const before = currentDocument();
	await set({ alignment: "centre" });
	expect(currentDocument()).toBe(before);
});

/** The lines of text on each page, those of repeated rows apart. */
const pageTexts = () =>
	currentLayout().pages.map(({ lines, repeats }) => ({
		own: lines.length,
		repeated: repeats.lines.length,
	}));

test("A row goes on over the end of a page unless it stays whole", async () => {
	await set({ rowHeight: 600, heightRule: "exactly" });
	await placeIn(2, 1);
	await session.run("text.type", { text: Array(10).fill("One").join("\n") });
	const whole = drawn().rows[1]?.height ?? 0;
	expect(currentLayout().pages).toHaveLength(2);
	const [broken] = pageTexts();
	expect(broken?.own).toBeGreaterThan(3);
	await set({ breakAcrossPages: false });
	expect(pageTexts()[0]?.own).toBe(3);
	expect(drawn().rows[1]?.height).toBeCloseTo(whole, 0);
});

test("Header rows show again on each page, apart from the rows of the table", async () => {
	await session.run("text.type", { text: "Head" });
	await placeIn(3, 1);
	await session.run("text.type", { text: Array(120).fill("One").join("\n") });
	expect(pageTexts().every(({ repeated }) => repeated === 0)).toBe(true);
	await placeIn(1, 1);
	await set({ repeatHeader: true });
	const [first, ...others] = pageTexts();
	expect(first?.repeated).toBe(0);
	expect(others.length).toBeGreaterThan(0);
	expect(others.every(({ repeated }) => repeated === 3)).toBe(true);
	expect(drawn().rows).toHaveLength(3);
});
