import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	saveDocx,
	select,
	textAt,
	word,
} from "./support.ts";
import { labelsOf, levelOf, numIdOf, openNumbered } from "./support-paragraph.ts";

test("press.numbering.apply", async () => {
	const tool = await openFile(makeLine(random("press.numbering.apply")).file);
	await place(tool, 1);
	await tool.run("paragraph.numbering");
	expect(paragraphAt(tool, 1)).toMatchObject({
		...{ style: "List Paragraph", list: { label: "1.", level: 1 } },
	});
	expect(levelOf(await saveDocx(tool), 1)).toMatchObject({
		...{ start: 1, format: "decimal", text: "%1.", left: 36, hanging: 18 },
	});
	await tool.run("paragraph.numbering");
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Normal", list: null });
});

test("press.numbering.levels-saved", async () => {
	const tool = await openFile(makeLine(random("press.numbering.levels-saved")).file);
	await place(tool, 1);
	await tool.run("paragraph.numbering", { style: "A. B. C." });
	expect(labelsOf(tool, 1)).toEqual(["A."]);
	const docx = await saveDocx(tool);
	const levels = docx.numbering.levels(numIdOf(docx, 1));
	const repeated = ["decimal", "lowerLetter", "lowerRoman"];
	expect(levels.map(({ format, text, left }) => ({ format, text, left }))).toEqual(
		Array.from({ length: 9 }, (_, index) => ({
			format: index === 0 ? "upperLetter" : repeated[index % 3],
			...{ text: `%${index + 1}.`, left: 36 * (index + 1) },
		})),
	);
	for (const level of levels.filter(({ format }) => format === "lowerRoman")) {
		expect(["right", "end"]).toContain(level.align);
		expect(level.hanging).toBe(9);
	}
});

test("press.numbering.replace-bullets", async () => {
	const tool = await openFile(makeDocument(random("press.numbering.replace-bullets")).file);
	await place(tool, 8, 1);
	await tool.run("paragraph.numbering", { style: "1) 2) 3)" });
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1)", "2)", "3)"]);
	await placeAtEnd(tool, 7);
	await tool.run("text.type", { text: "\n" });
	expect(textAt(tool, 8)).toBe("");
	expect(labelsOf(tool, 7, 8, 9, 10)).toEqual(["1)", "2)", "3)", "4)"]);
});

test("press.numbering.join", async () => {
	const { tool } = await openNumbered(random("press.numbering.join"));
	await place(tool, 10);
	await tool.run("paragraph.numbering");
	await place(tool, 11);
	await tool.run("paragraph.numbering");
	expect(labelsOf(tool, 7, 8, 9, 10, 11)).toEqual(["1.", "2.", "3.", "4.", "1."]);
});

test("press.numbering.define", async () => {
	const values = random("press.numbering.define");
	const name = word(values);
	const format = `${name} %1:`;
	const tool = await openFile(makeDocument(values).file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	const settings = { numberStyle: "I, II, III, …", format, alignment: "Right" };
	await tool.run("list.define-number", settings);
	const labels = [`${name} I:`, `${name} II:`, `${name} III:`];
	expect(labelsOf(tool, 7, 8, 9)).toEqual(labels);
	const level = levelOf(await saveDocx(tool), 7);
	expect(level).toMatchObject({ format: "upperRoman", text: format });
	expect(["right", "end"]).toContain(level.align);
	await place(tool, 3);
	await tool.run("paragraph.numbering", { style: format });
	expect(labelsOf(tool, 3, 7, 8, 9)).toEqual([`${name} I:`, ...labels]);
});

test("press.numbering.settings", async () => {
	const tool = await openFile(makeLine(random("press.numbering.settings")).file);
	await place(tool, 1);
	await expectSettings(tool, "press.numbering");
	expect(await dialogSettings(tool, "list.define-number")).toMatchObject({
		...{ numberStyle: "1, 2, 3, …", format: "%1.", alignment: "Left" },
	});
});
