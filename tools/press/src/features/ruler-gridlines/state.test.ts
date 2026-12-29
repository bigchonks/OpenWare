import type { HeadlessPlatform } from "@openware/tool-sdk/headless";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { currentLayout } from "../../model/state.ts";
import { columnBorders, dropBorder, dropMargin, marginPlace, rowBorders } from "./state.ts";

const GRID = "view.grid-settings";
const SETTINGS = "word/settings.xml";

let session: Awaited<ReturnType<typeof createSession>>;

const run = (command: string, args: object = {}) => session.run(command, { ...args });
const shown = async () => (await run("dialog.settings", { command: GRID })) as object;
const rectangle = () => session.state().objects[0];

async function savedSettings(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files[SETTINGS] ?? new Uint8Array());
}

/** Opens the document as it is saved with some more settings. */
async function reopenWith(settings: string): Promise<void> {
	const files = unzipSync((await session.save()).bytes);
	const xml = strFromU8(files[SETTINGS] ?? new Uint8Array());
	files[SETTINGS] = strToU8(xml.replace("</w:settings>", `${settings}</w:settings>`));
	await session.open([{ name: "changed.docx", bytes: zipSync(files) }]);
}

/** A device whose scratch storage keeps what is written to it. */
function device(): HeadlessPlatform {
	const files = new Map<string, Uint8Array>();
	return {
		scratch: {
			read: async (path: string) => files.get(path) ?? null,
			write: async (path: string, data: Uint8Array) => void files.set(path, data),
			remove: async (path: string) => void files.delete(path),
			list: async () => [],
		},
	} as unknown as HeadlessPlatform;
}

beforeEach(async () => {
	session = await createSession();
});

test("The rulers stay on through Outline view, and cannot be switched there or in a note", async () => {
	await run("view.ruler");
	await run("view.outline");
	await run("view.ruler");
	expect(session.state().rulers).toBe(true);
	await run("view.print-layout");
	await run("note.insert-footnote");
	expect(session.state().disabled).toContain("view.ruler");
});

test("Gridlines show in Print Layout alone, and are no change of the document", async () => {
	await run("view.gridlines");
	await run("view.draft");
	expect(session.state().gridlines).toBe(false);
	await run("view.gridlines");
	expect(session.state()).toMatchObject({ gridlines: true, view: "print-layout", undo: [] });
	expect(session.state().document.unsaved).toBe(false);
});

test("The spacing is one step of Undo, and the origin is saved with a grid of its own", async () => {
	await run(GRID, { useMargins: false, verticalSpacing: 12 });
	const settings = await savedSettings();
	expect(settings).toContain('<w:drawingGridVerticalSpacing w:val="240"/>');
	expect(settings).toContain("<w:doNotUseMarginsForDrawingGridOrigin/>");
	expect(settings).toContain('<w:drawingGridHorizontalOrigin w:val="1440"/>');
	expect(session.state().undo).toEqual(["Grid and Guides"]);
	await run("edit.undo");
	expect(await shown()).toMatchObject({ useMargins: true, verticalSpacing: 9 });
});

test("Settings that are out of range change nothing", async () => {
	for (const bad of [
		{ horizontalSpacing: 0 },
		{ horizontalSpacing: Number.NaN },
		{ verticalOrigin: 1e12 },
		{ verticalEvery: 1.5 },
		{ snapToGrid: "yes" },
		{ displayGridlines: true, asDefault: 3 },
	]) {
		await expect(run(GRID, bad)).rejects.toThrow();
	}
	expect(session.state()).toMatchObject({ undo: [], gridlines: false });
});

test("A file with a grid that none can have opens with the usual one", async () => {
	await reopenWith(
		'<w:drawingGridHorizontalSpacing w:val="0"/><w:drawingGridVerticalSpacing w:val="9999999"/><w:displayHorizontalDrawingGridEvery w:val="0"/>',
	);
	expect(await shown()).toMatchObject({
		...{ horizontalSpacing: 9, verticalSpacing: 9, verticalEvery: 1 },
	});
});

test("New documents take the settings that are set as default, also in the next session", async () => {
	const platform = device();
	session = await createSession(platform);
	await run(GRID, { horizontalSpacing: 20, snapToGrid: true, asDefault: true });
	await run(GRID, { horizontalSpacing: 30, snapToGrid: false });
	await run("file.new", { unsaved: "discard" });
	expect(await shown()).toMatchObject({ horizontalSpacing: 20, snapToGrid: true });
	session = await createSession(platform);
	expect(await shown()).toMatchObject({ horizontalSpacing: 20, snapToGrid: true });
	expect(session.state().document.unsaved).toBe(false);
});

test("An object snaps to the grid that shows, and with a guide switched off only to that", async () => {
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 250, toY: 300 });
	await run(GRID, { pageGuides: false });
	const drag = { x: 175, y: 250, toX: 299, toY: 520 };
	await run("object.drag", drag);
	expect(rectangle()?.left).toBeCloseTo(224);
	await run("edit.undo");
	await run("view.gridlines");
	await run("object.drag", drag);
	expect(rectangle()?.left).toBeCloseTo(225);
	expect(rectangle()?.top).toBeCloseTo(468);
});

test("An arrow key moves an object by the grid's spacing", async () => {
	await run("shape.draw", { shape: "Rectangle", x: 100, y: 200, toX: 250, toY: 300 });
	await run(GRID, { horizontalSpacing: 20 });
	await run("object.nudge", { direction: "right" });
	expect(rectangle()?.left).toBeCloseTo(120);
});

test("The rulers' markers move the margins, those of facing pages by their side", async () => {
	await run("text.type", { text: "One" });
	dropMargin(session, "left", 10);
	dropMargin(session, "bottom", 10);
	expect(currentLayout().pages[0]?.margins).toMatchObject({ left: 82, bottom: 62 });
	await run("layout.page-setup", { multiplePages: "Mirror margins" });
	await run("insert.page-break");
	await run("text.type", { text: "Two" });
	dropMargin(session, "right", -8);
	expect(marginPlace("right")).toBeCloseTo(595.3 - 90);
	expect(currentLayout().pages[0]?.margins.left).toBeCloseTo(90);
});

test("The rulers' markers move the borders of the cursor's table", async () => {
	await run("table.insert", { columns: 2, rows: 2 });
	const [edge, middle] = columnBorders();
	if (middle === undefined || edge === undefined) throw new Error("There is no border");
	dropBorder(session, middle, 20);
	expect(columnBorders()[1]?.place).toBeCloseTo(middle.place + 20, 0);
	const [first] = rowBorders();
	if (first === undefined) throw new Error("There is no row");
	dropBorder(session, first, 30);
	expect(rowBorders()[0]?.place).toBeCloseTo(first.place + 30, 0);
});
