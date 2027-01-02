import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { placeAtPoint, selectedAreas } from "../../model/hit-test.ts";
import { offsetToX } from "../../model/lines.ts";
import { selectionOf } from "../../model/selection.ts";
import { currentLayout } from "../../model/state.ts";
import { textDirectionAction } from "./state.ts";

const LONG = "The quick brown fox jumps over the lazy dog. ".repeat(4).trim();
/** The width between the margins of a new document's A4 page. */
const COLUMN = 451.3;

let session: Awaited<ReturnType<typeof createSession>>;

beforeEach(async () => {
	session = await createSession();
});

const type = (text: string) => session.run("text.type", { text });
const turn = (direction: unknown) => session.run("paragraph.direction", { direction });

function paragraphs() {
	return session.state().body.filter((block) => block.kind === "paragraph");
}

const directions = () => paragraphs().map(({ direction }) => direction);

/** The lines of the document as they stand in their column. */
function lines() {
	return currentLayout().pages.flatMap((page) => page.lines.map(({ box }) => box));
}

/** What a line of the document reads from left to right, its parts that run from right to left in brackets. */
function shown(at = 0) {
	return lines()
		[at]?.line.segments.map(({ text, isRightToLeft }) => (isRightToLeft ? `[${text}]` : text))
		.join("");
}

async function documentFiles() {
	const { bytes } = await session.save({ name: "turned", format: "docx" });
	return unzipSync(bytes);
}

async function paragraphXml(): Promise<string> {
	const xml = strFromU8((await documentFiles())["word/document.xml"] ?? new Uint8Array());
	return /<w:pPr>.*?<\/w:pPr>/.exec(xml)?.[0] ?? "";
}

test("Text starts at the right edge, with its full stop on the left and its words in order", async () => {
	await type("The fox.");
	await turn("right-to-left");
	const [box] = lines();
	expect(shown()).toBe("[.]The fox");
	expect((box?.line.left ?? 0) + (box?.line.width ?? 0)).toBeCloseTo(COLUMN, 0);
	await session.run("paragraph.align-left");
	expect(lines()[0]?.line.left).toBeCloseTo(0);
});

test("Every line of justified text reaches both edges but the last, which ends on the right", async () => {
	await type(LONG);
	await session.run("paragraph.justify");
	await turn("right-to-left");
	expect(paragraphs()[0]?.align).toBe("justified");
	const all = lines().map(({ line }) => line);
	expect(all.length).toBeGreaterThan(1);
	// The space that a line wraps at goes on past its left edge.
	expect(all[0]?.segments.find(({ text }) => text.trim() !== "")?.left).toBeCloseTo(0);
	const last = all.at(-1);
	expect(last?.left).toBeGreaterThan(100);
	expect((last?.left ?? 0) + (last?.width ?? 0)).toBeCloseTo(COLUMN, 0);
});

test("A point on the page finds the character drawn there, and a selection covers what it holds", async () => {
	await type("The שלום.");
	await turn("right-to-left");
	expect(shown()).toBe("[ שלום.]The");
	const layout = currentLayout();
	const [placed] = layout.pages[0]?.lines ?? [];
	if (placed === undefined) throw new Error("no line");
	for (const offset of [1, 2, 5, 6, 7]) {
		const x = placed.left + offsetToX(placed.box.line, offset);
		const at = placeAtPoint(layout, { page: 0, x, y: placed.top + 2 }, "body");
		expect(at?.offset).toBe(offset);
	}
	const range = { in: null, paragraph: 1, start: 2, to: 1, end: 6 };
	const areas = selectedAreas(layout, selectionOf(range));
	expect(areas).toHaveLength(2);
});

test("The indent commands, Tab and Backspace act on the right", async () => {
	await type("Fox");
	await turn("right-to-left");
	await session.run("paragraph.increase-indent");
	await session.run("text.place", { paragraph: 1, offset: 0 });
	await type("\t");
	expect(paragraphs()[0]?.indent).toEqual({ left: 0, right: 36, firstLine: 36 });
	expect((lines()[0]?.line.left ?? 0) + (lines()[0]?.line.width ?? 0)).toBeCloseTo(COLUMN - 72, 0);
	await session.run("paragraph.drag-indent", { marker: "left", position: 50 });
	await session.run("paragraph.drag-indent", { marker: "first-line", position: 20 });
	expect(paragraphs()[0]?.indent).toEqual({ left: 50, right: 36, firstLine: -16 });
	expect(await paragraphXml()).toContain('<w:ind w:left="720" w:right="1000" w:hanging="320"/>');
});

test("The Paragraph dialog shows and sets what is drawn", async () => {
	await type("Fox");
	await turn("right-to-left");
	await session.run("format.paragraph", { left: 10, alignment: "Left" });
	expect(paragraphs()[0]).toMatchObject({ align: "left", indent: { left: 10, right: 0 } });
	expect(await paragraphXml()).toMatch(/w:right="200".*<w:jc w:val="right"\/>/);
});

test("A bullet stands on the right of its text, and a drop cap too", async () => {
	await type("Fox");
	await turn("right-to-left");
	await session.run("paragraph.bullets");
	const [item] = lines();
	expect(item?.label?.left).toBeGreaterThan((item?.line.left ?? 0) + (item?.line.width ?? 0));
	expect(paragraphs()[0]?.indent).toEqual({ left: 0, right: 36, firstLine: -18 });
	await session.run("paragraph.bullets");
	await type(LONG);
	await session.run("insert.drop-cap", { position: "dropped" });
	const segments = lines()[0]?.line.segments ?? [];
	expect(segments.at(-1)).toMatchObject({ text: "F", isDropped: true });
});

test("A tab stop counts from the right edge", async () => {
	await type("a\tb");
	await session.run("paragraph.add-tab", { position: 100, alignment: "Left" });
	await turn("right-to-left");
	const tabbed = lines()[0]?.line;
	expect(tabbed?.segments.map(({ text }) => text)).toEqual(["b", "\t", "a"]);
	const [last] = tabbed?.segments ?? [];
	expect((last?.left ?? 0) + (last?.width ?? 0)).toBeCloseTo(COLUMN - 100, 0);
});

test("Text goes round an object from the right", async () => {
	await type(LONG);
	await turn("right-to-left");
	await session.run("shape.draw", { shape: "Rectangle", x: 200, y: 60, toX: 350, toY: 130 });
	await session.run("arrange.wrap", { style: "square" });
	const segments = lines()[0]?.line.segments ?? [];
	const beside = segments.findIndex(({ gap }) => gap > 0);
	expect(beside).toBeGreaterThan(0);
	const [left, right] = [segments.slice(0, beside), segments.slice(beside)];
	expect(right[0]?.start).toBe(0);
	expect(left[0]?.start).toBeGreaterThan(0);
});

test("Only the selected paragraphs turn, as one step to undo", async () => {
	await type("One\nTwo\nThree");
	await session.run("text.select", { paragraph: 2, start: 0, to: 3, end: 1 });
	const steps = session.state().undo.length;
	await turn("right-to-left");
	expect(directions()).toEqual(["left-to-right", "right-to-left", "right-to-left"]);
	expect(session.state().undo).toHaveLength(steps + 1);
	expect(session.state().undo[0]).toBe("Text Direction");
	await turn("right-to-left");
	expect(session.state().undo).toHaveLength(steps + 1);
	await session.run("edit.undo");
	expect(directions()).toEqual(Array.from({ length: 3 }, () => "left-to-right"));
});

test("A paragraph whose style runs right to left keeps w:bidi off of its own", async () => {
	await type("Fox");
	const files = await documentFiles();
	const styles = strFromU8(files["word/styles.xml"] ?? new Uint8Array());
	const turned = styles.replace(
		/(<w:style [^>]*w:styleId="Normal"[^>]*>.*?)(<\/w:style>)/s,
		"$1<w:pPr><w:bidi/></w:pPr>$2",
	);
	const bytes = zipSync({ ...files, "word/styles.xml": strToU8(turned) });
	await session.open([{ name: "turned.docx", bytes }]);
	expect(directions()).toEqual(["right-to-left"]);
	await turn("left-to-right");
	expect(directions()).toEqual(["left-to-right"]);
	expect(await paragraphXml()).toContain('<w:bidi w:val="0"/>');
	await turn("right-to-left");
	expect(await paragraphXml()).not.toContain("w:bidi");
});

test("The menu checks the direction that all the paragraphs have", async () => {
	await type("One\nTwo");
	const checked = () =>
		textDirectionAction(session, session.state()).submenu?.map((item) =>
			"checked" in item ? item.checked : undefined,
		);
	expect(checked()).toEqual([true, false]);
	await turn("right-to-left");
	expect(checked()).toEqual([false, true]);
	await session.run("select.all");
	expect(checked()).toEqual([false, false]);
});

test("Nothing turns without a direction or while Viewing", async () => {
	await type("Fox");
	for (const direction of [undefined, "up"]) {
		await expect(turn(direction)).rejects.toThrow("direction must be one");
	}
	await session.run("tracking.mode", { mode: "Viewing" });
	expect(session.state().disabled).toContain("paragraph.direction");
	expect(textDirectionAction(session, session.state()).disabled).toBe(true);
	await turn("right-to-left").catch(() => undefined);
	expect(directions()).toEqual(["left-to-right"]);
});
