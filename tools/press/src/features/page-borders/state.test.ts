import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { pageBorderStrokes } from "../../model/page-border-strokes.ts";
import { currentLayout } from "../../model/state.ts";
import { pageBordersAction } from "./state.ts";

const COMMAND = "design.page-borders";

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const draw = (settings = {}) => session.run(COMMAND, settings);

/** What the dialog shows with some of its settings changed. */
const settings = (typed = {}) =>
	session.run("dialog.settings", { command: COMMAND, settings: typed });

async function savedPart(path: string): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files[path] ?? new Uint8Array());
}

/** Opens a new document's file with a page border written by hand. */
async function openBordered(borders: string): Promise<void> {
	const parts = unzipSync((await session.save()).bytes);
	const xml = strFromU8(parts["word/document.xml"] ?? new Uint8Array());
	const changed = xml.replace(/(<w:pgMar [^>]*>)/, `$1${borders}`);
	parts["word/document.xml"] = strToU8(changed);
	await session.open([{ name: "bordered.docx", bytes: zipSync(parts) }]);
}

/** Where the border of the first page stands. */
function area() {
	return currentLayout().pages[0]?.border?.area;
}

/** The paths that the border of the first page is drawn with. */
function strokes() {
	const border = currentLayout().pages[0]?.border;
	return border ? pageBorderStrokes(border) : [];
}

test("A border is measured from the edge of the page or from the text", async () => {
	await draw({ setting: "Box", width: 1 });
	expect(area()).toMatchObject({ left: 24.5, top: 24.5 });
	await draw({ measureFrom: "Text" });
	expect(area()).toMatchObject({ left: 67.5, top: 70.5 });
	expect(await settings()).toMatchObject({ margins: { top: 1, bottom: 1, left: 4, right: 4 } });
	await draw({ margins: { left: 10 } });
	expect(area()).toMatchObject({ left: 61.5, top: 70.5 });
});

test("A border measured from the text goes round the header unless it is told not to", async () => {
	await session.run("header.edit", { kind: "header" });
	await session.run("text.type", { text: "Report" });
	await session.run("header.close");
	await draw({ setting: "Box", measureFrom: "Text" });
	const top = area()?.top ?? 0;
	expect(top).toBeLessThan(40);
	await draw({ surroundHeader: false });
	expect(area()?.top).toBeGreaterThan(top + 20);
	expect(await savedPart("word/settings.xml")).toContain("<w:bordersDoNotSurroundHeader/>");
	expect(await settings()).toMatchObject({ surroundHeader: false, surroundFooter: true });
});

test("Paragraph borders and table edges at the margins move onto the border of the page", async () => {
	await session.run("format.borders", { border: "outside" });
	await session.run("table.insert", { columns: 2, rows: 1 });
	const margins = { top: 1, bottom: 1, left: 20, right: 20 };
	await draw({ setting: "Box", measureFrom: "Text", margins, alignEdges: true });
	const left = area()?.left ?? 0;
	const { lines = [], cells = [] } = currentLayout().pages[0]?.body ?? {};
	expect(cells.map((cell) => cell.left)[0]).toBeCloseTo(left);
	const [framed] = lines.filter(({ box }) => box.frame !== undefined);
	const { frame } = framed?.box ?? {};
	const middle = (framed?.left ?? 0) + (frame?.start ?? 0) - (frame?.left?.width ?? 0) / 2;
	expect(middle).toBeCloseTo(left);
});

test("Choosing art and lines sets the width that they start with", async () => {
	expect(await settings({ art: "Dots" })).toMatchObject({ width: 12 });
	await draw({ setting: "Box", art: "Hearts", width: "20" });
	expect(await settings()).toMatchObject({ art: "Hearts", width: 20 });
	expect(await settings({ style: "Dotted" })).toMatchObject({ art: "(none)", width: 0.5 });
	expect(await settings({ art: "Stars" })).toMatchObject({ width: 12 });
	await expect(draw({ width: 40 })).rejects.toThrow("Width must be between 1 and 31 pt.");
});

test("Every art is drawn on the four sides", async () => {
	const arts = ["Dots", "Squares", "Dashes", "Diamonds", "Triangles"];
	for (const art of [...arts, "Stars", "Hearts", "Checks"]) {
		await draw({ setting: "Box", art });
		expect(strokes().map(({ isFilled }) => isFilled)).toEqual([true, true, true, true]);
	}
	for (const art of ["Zigzag", "Wave"]) {
		await draw({ setting: "Box", art });
		expect(strokes().map(({ width }) => width.toFixed(1))).toEqual(["2.4", "2.4", "2.4", "2.4"]);
	}
	for (const { path } of strokes()) expect(path).not.toMatch(/NaN|Infinity/);
});

test("None takes the border away in one step, and changes nothing where there is none", async () => {
	await draw({ setting: "None" });
	expect(session.state().undo).toEqual([]);
	await draw({ setting: "Box" });
	await draw({ setting: "None" });
	expect(session.state().pages[0]?.border).toBeNull();
	expect(await savedPart("word/document.xml")).not.toContain("w:pgBorders");
	await session.run("edit.undo");
	expect(session.state().pages[0]?.border).toMatchObject({ width: 0.5 });
});

test("The dialog opens with the pages that show the border", async () => {
	await draw({ setting: "Box", applyTo: "This section - All except first page" });
	expect(session.state().pages[0]?.border).toBeNull();
	expect(await settings()).toMatchObject({
		setting: "Box",
		applyTo: "This section - All except first page",
	});
});

test("A border that a file gives without sense is drawn as far as it makes any", async () => {
	const side = 'w:sz="99999999" w:space="99999999" w:color="nothing"';
	await openBordered(
		`<w:pgBorders w:display="none"><w:top w:val="apples" ${side}/><w:left w:val="single" ${side}/><w:right/></w:pgBorders>`,
	);
	expect(session.state().pages[0]?.border).toEqual({
		sides: ["top", "left"],
		art: "Dots",
		width: 31,
	});
	expect(strokes().length).toBe(2);
	expect(await savedPart("word/document.xml")).toContain('w:val="apples"');
});

test("A border behind the text is saved so, and arguments that make no sense change nothing", async () => {
	await draw({ setting: "Box", alwaysInFront: false });
	expect(await savedPart("word/document.xml")).toContain('<w:pgBorders w:zOrder="back"');
	const undo = session.state().undo;
	const wrong = [
		{ sides: ["inside-horizontal"] },
		{ sides: "top" },
		{ width: 7 },
		{ margins: { top: 1e9 } },
		{ margins: 3 },
		{ applyTo: "Page" },
		{ alignEdges: "yes" },
		{ colour: "Blurple" },
	];
	for (const each of wrong) await expect(draw(each)).rejects.toThrow();
	expect(session.state().undo).toEqual(undo);
});

test("The item of Design is disabled while a shape is selected", async () => {
	const isDisabled = () => pageBordersAction(session.state()).disabled;
	expect(isDisabled()).toBe(false);
	await session.run("shape.draw", { shape: "Rectangle", page: 1, x: 100, y: 100 });
	expect(isDisabled()).toBe(true);
});
