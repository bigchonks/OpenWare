import { strFromU8, unzipSync } from "fflate";
import { beforeEach, expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { selection } from "../../model/document.ts";
import { selectedAreas } from "../../model/hit-test.ts";
import { currentLayout } from "../../model/state.ts";

let session: Awaited<ReturnType<typeof createSession>>;

const RECTANGLE = "Rectangle 1";
const DISTANCE = "The distance must be between 0 pt and 1584 pt.";

const wrap = (style: unknown) => session.run("arrange.wrap", { style });
const options = (args: object) => session.run("arrange.wrap-options", { ...args });
const object = (name = RECTANGLE) => session.state().objects.find((each) => each.name === name);
const select = (...names: string[]) => session.run("object.select", { objects: names });
const text = () =>
	session
		.state()
		.body.map((block) =>
			block.kind === "paragraph" ? block.runs.map((run) => run.text).join("") : "",
		);

async function documentXml(): Promise<string> {
	const files = unzipSync((await session.save()).bytes);
	return strFromU8(files["word/document.xml"] ?? new Uint8Array());
}

function draw(x: number, y: number, toX: number, toY: number): Promise<unknown> {
	return session.run("shape.draw", { shape: "Rectangle", x, y, toX, toY });
}

async function lineCount(): Promise<number> {
	return ((await session.run("review.word-count")) as { lines: number }).lines;
}

beforeEach(async () => {
	session = await createSession();
	await session.run("text.type", { text: `${"word ".repeat(60)}\nlast` });
	await draw(200, 72, 350, 130);
});

test("Text goes round an object and is saved so, and opens the same", async () => {
	const lines = await lineCount();
	await select(RECTANGLE);
	await wrap("square");
	expect(await lineCount()).toBeGreaterThan(lines);
	const before = session.state().objects;
	const { bytes } = await session.save();
	await session.open([{ name: "wrapped.docx", bytes }]);
	expect(session.state().objects).toEqual(before);
	expect(await lineCount()).toBeGreaterThan(lines);
});

test("Selected text shows as selected beside an object and not on it", async () => {
	await wrap("square");
	await session.run("text.select", { paragraph: 1, start: 0, to: 1, end: 60 });
	const selected = selection();
	const areas = selected.kind === "text" ? selectedAreas(currentLayout(), selected) : [];
	const [first, second] = areas;
	expect(second?.top).toBe(first?.top);
	expect((first?.left ?? 0) + (first?.width ?? 0)).toBeLessThanOrEqual(191.01);
	expect(second?.left).toBeCloseTo(359);
});

test("Text above and below an object leaves its height free", async () => {
	await select(RECTANGLE);
	await wrap("top-and-bottom");
	await session.run("text.place", { paragraph: 1, offset: 0 });
	const { top = 0, height = 0 } = object() ?? {};
	expect(top).toBeCloseTo(72);
	expect(await documentXml()).toContain("<wp:wrapTopAndBottom/>");
	await draw(80, 300, 100, 320);
	expect(object("Rectangle 2")?.anchor.paragraph).toBe(2);
	expect(top + height).toBeCloseTo(130);
});

test("An object goes in line and floats again where it was", async () => {
	await wrap("in-line");
	expect(text()[0]).toMatch(/^\uFFFCword/);
	const inLine = object();
	expect(inLine).toMatchObject({ wrapping: "in-line", width: 150, height: 58 });
	const inLineXml = await documentXml();
	expect(inLineXml).not.toMatch(/wp:anchor|relativeHeight|wp:positionH/);
	await wrap("in-front");
	expect(text()[0]).toMatch(/^word/);
	expect(object()?.left).toBeCloseTo(inLine?.left ?? 0);
	// Its top is then the top of its line, which has some room above the object.
	expect(object()?.top).toBeCloseTo(72);
	await session.run("edit.undo");
	expect(await documentXml()).toBe(inLineXml);
});

test("Several objects go in line in their order, with the size they have on the page", async () => {
	await draw(100, 80, 150, 120);
	await select("Rectangle 2");
	await session.run("object.size", { relativeWidth: 50 });
	const wide = object("Rectangle 2")?.width;
	await select("Rectangle 2", RECTANGLE);
	await wrap("in-line");
	expect(text()[0]).toMatch(/^\uFFFC\uFFFCword/);
	expect(object("Rectangle 2")?.width).toBeCloseTo(wide ?? 0);
	expect(await documentXml()).not.toContain("wp14:sizeRelH");
	await wrap("behind");
	expect(session.state().objects.map(({ wrapping }) => wrapping)).toEqual(["behind", "behind"]);
});

test("What is left out of the options stays", async () => {
	await options({ style: "tight", sides: "right", left: 20 });
	await options({ right: 5 });
	const xml = await documentXml();
	expect(xml).toContain('<wp:wrapTight wrapText="right">');
	expect(xml).toMatch(/distL="254000" distR="63500"/);
	expect(session.state().undo.slice(0, 2)).toEqual(["Wrap Text", "Wrap Text"]);
	await options({});
	expect(await documentXml()).toBe(xml);
});

test("An object is measured from its paragraph or from the page, and stays where it is", async () => {
	const before = object();
	await session.run("arrange.fix-position");
	expect(await documentXml()).toContain('<wp:positionV relativeFrom="page">');
	expect(object()?.top).toBeCloseTo(before?.top ?? 0);
	await session.run("arrange.move-with-text");
	expect(await documentXml()).toContain('<wp:positionV relativeFrom="paragraph">');
	expect(object()?.top).toBeCloseTo(before?.top ?? 0);
	expect(object()?.left).toBeCloseTo(before?.left ?? 0);
});

test("Headings that nothing follows go round an object as other text does", async () => {
	await session.run("text.place", { paragraph: 2, offset: 0 });
	await session.run("style.heading", { level: 1 });
	await select(RECTANGLE);
	await wrap("square");
	expect(session.state().pages).toHaveLength(1);
});

test("The commands are disabled without an object they can change", async () => {
	const all = ["arrange.wrap", "arrange.wrap-options"];
	const placing = ["arrange.move-with-text", "arrange.fix-position"];
	expect(session.state().disabled).not.toEqual(expect.arrayContaining(all));
	await wrap("in-line");
	expect(session.state().disabled).toEqual(expect.arrayContaining(placing));
	expect(session.state().disabled).not.toContain("arrange.wrap");
	await session.run("text.place", { paragraph: 1, offset: 0 });
	expect(session.state().disabled).toEqual(expect.arrayContaining([...all, ...placing]));
});

test("arrange.wrap takes bad input", async () => {
	const before = await documentXml();
	for (const style of [undefined, "round", 3, null]) {
		await expect(wrap(style)).rejects.toThrow("style must be one of");
	}
	expect(await documentXml()).toBe(before);
});

test("arrange.wrap-options takes bad input", async () => {
	const before = await documentXml();
	for (const distance of [-1, 1585, Number.NaN, "9", null]) {
		await expect(options({ style: "square", top: distance })).rejects.toThrow(DISTANCE);
	}
	await expect(options({ sides: "up" })).rejects.toThrow("sides must be one of");
	expect(session.state().problem).toContain("sides must be one of");
	expect(await documentXml()).toBe(before);
});
