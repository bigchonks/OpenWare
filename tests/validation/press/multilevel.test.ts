import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	find,
	makeDocument,
	makeLine,
	numberAt,
	openFile,
	type Press,
	paragraphAt,
	place,
	problemAfter,
	random,
	saveDocx,
	select,
	styleNamed,
	word,
} from "./support.ts";
import { labelsOf, levelOf, levelsOf, numIdOf } from "./support-paragraph.ts";

const HEADINGS = "1 Heading 1 1.1 Heading 2";

/** Gives the paragraphs at the cursor a list of the Multilevel List library. */
const choose = (tool: Press, list: string) => tool.run("list.multilevel", { list });

test("press.multilevel.library", async () => {
	const tool = await openFile(makeDocument(random("press.multilevel.library")).file);
	for (const [number, level] of [
		[8, 2],
		[9, 3],
	] as const) {
		await place(tool, number);
		await tool.run("list.level", { level });
	}
	await place(tool, 7);
	await choose(tool, "1. 1.1. 1.1.1.");
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "1.1.", "1.1.1."]);
	const docx = await saveDocx(tool);
	const abstract = docx.numbering.abstract(numIdOf(docx, 7));
	expect(find(abstract, "w:multiLevelType")?.attributes["w:val"]).toBe("multilevel");
	const levels = [1, 2, 3].map((level) => levelOf(docx, 7, level));
	expect(levels.map((level) => level.text)).toEqual(["%1.", "%1.%2.", "%1.%2.%3."]);
	expect(levels.map((level) => Math.round(level.left * 20))).toEqual([360, 792, 1224]);
});

test("press.multilevel.headings", async () => {
	const tool = await openFile(makeDocument(random("press.multilevel.headings")).file);
	await place(tool, 2);
	await choose(tool, HEADINGS);
	expect(labelsOf(tool, 2, 4, 6)).toEqual(["1", "1.1", "2"]);
	const docx = await saveDocx(tool);
	const numId = numIdOf(docx, 2);
	const names = Array.from({ length: 9 }, (_, index) => `Heading ${index + 1}`);
	expect(docx.numbering.levels(numId).map((level) => level.style)).toEqual(
		names.map((name) => name.replace(" ", "")),
	);
	for (const name of names) {
		const own = find(styleNamed(docx, name).xml, "w:pPr/w:numPr/w:numId");
		expect(numberAt(own, "w:val"), `the w:numId of ${name}`).toBe(numId);
	}
});

test("press.multilevel.heading-levels", async () => {
	const tool = await openFile(makeDocument(random("press.multilevel.heading-levels")).file);
	await place(tool, 2);
	await choose(tool, HEADINGS);
	await place(tool, 6);
	await tool.run("text.type", { text: "\t" });
	expect(paragraphAt(tool, 6).style).toBe("Heading 2");
	expect(labelsOf(tool, 2, 4, 6)).toEqual(["1", "1.1", "1.2"]);
	await place(tool, 10);
	await tool.run("style.apply", { style: "Heading 1" });
	expect(paragraphAt(tool, 10).style).toBe("Heading 1");
	expect(labelsOf(tool, 10)).toEqual(["2"]);
});

test("press.multilevel.define", async () => {
	const values = random("press.multilevel.define");
	const part = word(values);
	const tool = await openFile(makeDocument(values).file);
	await place(tool, 2);
	await tool.run("list.define-multilevel", {
		...{ level: 1, format: `${part} %1`, numberStyle: "I, II, III, …", linkTo: "Heading 1" },
		levels: [
			{
				...{ level: 2, format: "%1.%2", numberStyle: "1, 2, 3, …" },
				...{ legal: true, linkTo: "Heading 2" },
			},
		],
	});
	expect(labelsOf(tool, 2, 4, 6)).toEqual([`${part} I`, "1.1", `${part} II`]);
	const docx = await saveDocx(tool);
	expect(levelOf(docx, 2, 1)).toMatchObject({ format: "upperRoman", text: `${part} %1` });
	const legal = find(levelOf(docx, 2, 2).xml, "w:isLgl");
	expect(legal).toBeDefined();
	expect(["0", "false", "off"]).not.toContain(legal?.attributes["w:val"]);
});

test("press.multilevel.list-style", async () => {
	const values = random("press.multilevel.list-style");
	const [name, step] = [`${word(values)} list`, word(values)];
	const levels = [{ level: 1, format: `${step} %1` }];
	const define = () => tool.run("list.define-style", { name, levels });
	const tool = await openFile(makeDocument(values).file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	await define();
	const labels = [`${step} 1`, `${step} 2`, `${step} 3`];
	expect(labelsOf(tool, 7, 8, 9)).toEqual(labels);
	const docx = await saveDocx(tool);
	const style = styleNamed(docx, name);
	expect(style.type).toBe("numbering");
	const numId = numberAt(find(style.xml, "w:pPr/w:numPr/w:numId"), "w:val") ?? 0;
	const abstract = docx.numbering.abstract(numId);
	expect(find(abstract, "w:styleLink")?.attributes["w:val"]).toBe(style.id);
	expect(await problemAfter(tool, define)).toBe(`There is already a style named ${name}.`);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(labels);
});

test("press.multilevel.settings", async () => {
	const values = random("press.multilevel.settings");
	const [level, deeper] = values.pick([
		[2, 3],
		[3, 5],
		[4, 7],
	]);
	const tool = await openFile(makeLine(values).file);
	await place(tool, 1);
	await expectSettings(tool, "press.multilevel");
	const style = "list.define-style";
	expect(await dialogSettings(tool, style)).toMatchObject({ name: "Style1" });
	const name = word(values);
	expect(await dialogSettings(tool, style, { name })).toMatchObject({ name });
	const settings = { level, format: `%${level}.%${deeper}` };
	expect(await problemAfter(tool, () => tool.run("list.define-multilevel", settings))).toBe(
		`Level ${level} cannot show the number of level ${deeper}.`,
	);
	expect(levelsOf(tool, 1)).toEqual([null]);
});
