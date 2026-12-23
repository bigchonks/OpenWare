import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeDocument,
	makeLine,
	newDocument,
	numberAt,
	openFile,
	openFixture,
	type Press,
	paragraphAt,
	place,
	random,
	saveDocx,
} from "./support.ts";
import { pageBorders, twoSections } from "./support-styles.ts";

const SIDES = ["top", "bottom", "left", "right"] as const;
const sides = (names: readonly string[]) => names.map((name) => `w:${name}`).sort();
/** The numbers of the pages that show a border. */
const bordered = (tool: Press) =>
	tool.state().pages.flatMap((page, index) => (page.border === null ? [] : [index + 1]));

test("press.page-borders.box", async () => {
	const values = random("press.page-borders.box");
	const report = makeDocument(values);
	const width = values.pick(["0.75", "1", "1.5", "2.25", "3"]);
	const accent = values.int(1, 6);
	const tool = await openFile(report.file);
	await tool.run("design.page-borders", { setting: "Box", width, colour: `Accent ${accent}` });
	const docx = await saveDocx(tool);
	const borders = pageBorders(docx);
	expect(borders?.attributes["w:offsetFrom"]).toBe("page");
	expect(borders?.children.map((side) => side.name).sort()).toEqual(sides(SIDES));
	for (const side of borders?.children ?? []) {
		expect(side.attributes["w:val"], side.name).toBe("single");
		expect(numberAt(side, "w:sz"), side.name).toBe(Number(width) * 8);
		expect(numberAt(side, "w:space"), side.name).toBe(24);
		expect(side.attributes["w:themeColor"], side.name).toBe(`accent${accent}`);
	}
	expect(paragraphAt(docx, 3).own).not.toContain("w:pBdr");
});

test("press.page-borders.custom", async () => {
	const values = random("press.page-borders.custom");
	const report = makeDocument(values);
	const drawn = values.shuffle(SIDES).slice(0, 2);
	const space = values.int(5, 20);
	const tool = await openFile(report.file);
	await tool.run("design.page-borders", {
		setting: "Custom",
		sides: drawn,
		style: "Double solid lines",
		width: "0.75",
		measureFrom: "Text",
		margins: Object.fromEntries(drawn.map((side) => [side, space])),
	});
	const borders = pageBorders(await saveDocx(tool));
	expect(borders?.attributes["w:offsetFrom"] ?? "text").toBe("text");
	expect(borders?.children.map((side) => side.name).sort()).toEqual(sides(drawn));
	for (const side of borders?.children ?? []) {
		expect(side.attributes["w:val"], side.name).toBe("double");
		expect(numberAt(side, "w:sz"), side.name).toBe(6);
		expect(numberAt(side, "w:space"), side.name).toBe(space);
	}
});

test("press.page-borders.section", async () => {
	const values = random("press.page-borders.section");
	const { file } = twoSections(makeLine(values), values.int(2, 6));
	const tool = await openFile(file);
	await place(tool, 2);
	await tool.run("design.page-borders", { setting: "Box", applyTo: "This section" });
	expect(bordered(tool)).toEqual([2]);
	await tool.run("design.page-borders", { setting: "None", applyTo: "Whole document" });
	expect(bordered(tool)).toEqual([]);
	const docx = await saveDocx(tool);
	expect(docx.sections).toHaveLength(2);
	expect([1, 2].map((section) => pageBorders(docx, section))).toEqual([undefined, undefined]);
});

test("press.page-borders.first-page", async () => {
	const values = random("press.page-borders.first-page");
	const book = makeChapters(values, values.int(3, 6));
	const pages = Array.from({ length: book.count }, (_, index) => index + 1);
	const tool = await openFile(book.file);
	const drawOn = (applyTo: string) =>
		tool.run("design.page-borders", { setting: "Box", applyTo: `This section - ${applyTo}` });
	await drawOn("First page only");
	expect(bordered(tool)).toEqual([1]);
	expect(pageBorders(await saveDocx(tool))?.attributes["w:display"]).toBe("firstPage");
	await drawOn("All except first page");
	expect(bordered(tool)).toEqual(pages.slice(1));
	expect(pageBorders(await saveDocx(tool))?.attributes["w:display"]).toBe("notFirstPage");
});

test("press.page-borders.art", async () => {
	const tool = await newDocument();
	await tool.run("design.page-borders", { setting: "Box", art: "Stars" });
	const file = await tool.save();
	const borders = pageBorders(await saveDocx(tool));
	expect(borders?.children.map((side) => side.name).sort()).toEqual(sides(SIDES));
	for (const side of borders?.children ?? []) {
		expect(side.attributes["w:val"], side.name).toBe("stars");
		expect(numberAt(side, "w:sz"), side.name).toBe(12);
	}
	const reopened = await openFile(file);
	expect(reopened.state().pages.map((page) => page.border)).toEqual([
		{ art: "Stars", width: 12, sides: SIDES },
	]);
});

test("press.page-borders.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.page-borders");
	const dots = await dialogSettings(tool, "design.page-borders", { art: "Dots" });
	expect(Number(dots.width)).toBe(12);
	await tool.run("design.page-borders", { setting: "Box" });
	expect((await dialogSettings(tool, "design.page-borders")).setting).toBe("Box");
});
