import type { PressIn } from "@openware/tool-sdk/headless";
import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";

const SHADING = "format.shading";
const BORDERS = "format.borders";
const DIALOG = "format.borders-shading";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const type = (text: string) => session.run("text.type", { text });
const cell = (row: number, column: number): PressIn => ({ table: 1, row, column });
const cursorIn = (where: PressIn) => session.run("text.place", { in: where });
const select = (from: number, start: number, to: number, end: number) =>
	session.run("text.select", { paragraph: from, start, to, end });

async function saved(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

/** The elements of the saved document inside each `parent`, without their prefix and attributes. */
async function sidesIn(parent: string): Promise<string[]> {
	const boxes = (await saved()).matchAll(new RegExp(`<w:${parent}>(.*?)</w:${parent}>`, "g"));
	return [...boxes].map(([, inside = ""]) =>
		[...inside.matchAll(/<w:(\w+) [^>]*w:val="(\w+)"/g)]
			.map(([, name, line]) => `${name} ${line}`)
			.join(", "),
	);
}

/** The w:fill of each shading of the saved document. */
async function fills(): Promise<string[]> {
	return [...(await saved()).matchAll(/<w:shd [^>]*w:fill="(\w+)"/g)].map(([, fill = ""]) => fill);
}

/** What the dialog shows with some of its settings changed. */
const settings = (typed = {}) =>
	session.run("dialog.settings", { command: DIALOG, settings: typed });

const disabled = (command: string) => session.state().disabled.includes(command);

async function makeTable(): Promise<void> {
	await session.run("table.insert", { columns: 2, rows: 2 });
	await cursorIn(cell(1, 1));
}

test("Shading is of the selected characters, else of the paragraph, and repeats the last colour", async () => {
	await type("Plan the year");
	await session.run(SHADING);
	expect(await fills()).toEqual([]);
	await session.run(SHADING, { colour: "Yellow" });
	expect(session.state().undo[0]).toBe("Shading");
	await select(1, 0, 1, 4);
	await session.run(SHADING);
	expect(await fills()).toEqual(["FFFF00", "FFFF00"]);
	await session.run(SHADING, { colour: "No Colour" });
	expect(await fills()).toEqual(["FFFF00"]);
	await session.run("edit.undo");
	expect(await fills()).toEqual(["FFFF00", "FFFF00"]);
});

test("Borders draws the one chosen last, and naming one that is all there takes it away", async () => {
	await type("One\nTwo");
	await session.run(BORDERS);
	expect(await sidesIn("pBdr")).toEqual(["bottom single"]);
	await select(1, 0, 2, 3);
	await session.run(BORDERS, { border: "bottom" });
	expect(await sidesIn("pBdr")).toEqual(["bottom single", "bottom single"]);
	await session.run(BORDERS);
	expect(await sidesIn("pBdr")).toEqual([]);
	await session.run(BORDERS, { border: "all" });
	const all = "top single, left single, bottom single, right single, between single";
	expect(await sidesIn("pBdr")).toEqual([all, all]);
	await session.run(BORDERS, { border: "no-border" });
	expect(await sidesIn("pBdr")).toEqual([]);
});

test("In a table borders and shading are of the cells, and an edge is one line for both its cells", async () => {
	await makeTable();
	await session.run(SHADING, { colour: "Yellow" });
	expect(await fills()).toEqual(["FFFF00"]);
	await session.run(BORDERS, { border: "right" });
	const taken = await sidesIn("tcBorders");
	expect(taken).toHaveLength(2);
	expect(taken[0]).toMatch(/^right (nil|none)$/);
	expect(taken[1]).toMatch(/^left (nil|none)$/);
	await session.run(BORDERS, { border: "right" });
	expect(await sidesIn("tcBorders")).toEqual(["right single", "left single"]);
	await session.run(BORDERS, { border: "diagonal-down" });
	expect((await sidesIn("tcBorders"))[0]).toContain("tl2br single");
});

test("The dialog frames a whole table, and opens in it on the cell", async () => {
	await makeTable();
	expect(await settings()).toMatchObject({ applyTo: "Cell" });
	await session.run(DIALOG, { applyTo: "Table", setting: "Box", style: "Double solid lines" });
	const shown = await settings({ applyTo: "Table" });
	expect(shown).toMatchObject({ setting: "Box", style: "Double solid lines" });
	expect(await saved()).toContain('w:val="double"');
	expect(session.state().undo[0]).toBe("Borders and Shading");
});

test("The dialog changes only what is given, and shows what paragraphs differ in as null", async () => {
	await type("One\nTwo");
	await session.run(DIALOG, { setting: "Box", width: "3", colour: "#123456" });
	await session.run(DIALOG, { fill: "Yellow" });
	expect(await sidesIn("pBdr")).toEqual(["top single, left single, bottom single, right single"]);
	expect(await fills()).toEqual(["FFFF00"]);
	await select(1, 0, 2, 3);
	expect(await settings()).toMatchObject({ setting: null, fill: null });
	await session.run(DIALOG, { sides: ["top", "inside-horizontal"] });
	expect(await sidesIn("pBdr")).toEqual([
		"top single, between single",
		"top single, between single",
	]);
	expect(await settings()).toMatchObject({ setting: "Custom" });
});

test("What is no colour, border or setting is a problem and changes nothing", async () => {
	await type("Plan the year");
	const before = await saved();
	const { undo } = session.state();
	for (const colour of [null, 3, "", "yellowish", "toString", {}, "x".repeat(100_000)]) {
		await expect(session.run(SHADING, { colour })).rejects.toThrow();
	}
	for (const border of [null, 3, "", "Bottom", "toString", [], "inside-vertical"]) {
		await expect(session.run(BORDERS, { border })).rejects.toThrow();
	}
	for (const given of [
		{ setting: "Round" },
		{ style: "Wiggle" },
		{ width: "5" },
		{ width: Number.NaN },
		{ sides: "top" },
		{ sides: ["top", "middle"] },
		{ sides: Array.from({ length: 10_000 }, () => "nowhere") },
		{ fromText: { top: 32 } },
		{ fromText: { top: -1 } },
		{ fromText: [] },
		{ pattern: "21%" },
		{ patternColour: "No" },
	]) {
		await expect(session.run(DIALOG, given)).rejects.toThrow();
	}
	expect(await saved()).toBe(before);
	expect(session.state().undo).toEqual(undo);
});

test("Cell and Table are a problem outside a table", async () => {
	await type("Plan the year");
	for (const applyTo of ["Cell", "Table"]) {
		await expect(session.run(DIALOG, { applyTo, setting: "Box" })).rejects.toThrow(
			"Put the cursor in a table first.",
		);
	}
	expect(await sidesIn("pBdr")).toEqual([]);
	expect(disabled(DIALOG)).toBe(false);
});
