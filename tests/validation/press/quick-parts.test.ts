import { expect, test } from "vitest";
import {
	dialogSettings,
	expectCursor,
	expectSettings,
	makeDocument,
	makeLine,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	select,
	selectText,
	stylesIn,
	textAt,
	textsIn,
	writeDocx,
} from "./support.ts";
import { Cast, controlWith, type } from "./support-sources.ts";

const SAVE = "insert.save-building-block";

/** A line with a made-up name for a building block and the word the block is to hold. */
function lineAndBlock(id: string) {
	const values = random(id);
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const at = values.int(2, 6);
	return { line, cast, name: cast.next(), held: line.word(1, at).text, at };
}

test("press.quick-parts.autotext", async () => {
	const { line, name, held } = lineAndBlock("press.quick-parts.autotext");
	const tool = await openFile(line.file);
	await selectText(tool, 1, held);
	await tool.run("text.bold", { on: true });
	await tool.run(SAVE, { name });
	await tool.run("file.new", { unsaved: "discard" });
	await type(tool, `See ${name}`);
	await tool.run("insert.autotext");
	expect(textsIn(tool)).toEqual([`See ${held}`]);
	const paragraph = paragraphAt(tool, 1);
	const bold = (start: number, end: number) =>
		runsBetween(paragraph, start, end).map((run) => run.bold);
	expect(bold(0, 4)).not.toContain(true);
	expect(bold(4, 4 + held.length)).not.toContain(false);
	expectCursor(tool, 1, 4 + held.length);
});

test("press.quick-parts.own-paragraph", async () => {
	const values = random("press.quick-parts.own-paragraph");
	const report = makeDocument(values);
	const name = new Cast(values, report).next();
	const [heading, text] = [report.paragraph(4).text, report.paragraph(5).text];
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 4, start: 0, to: 5, end: text.length });
	await tool.run(SAVE, { name, options: "Insert content in its own paragraph" });
	await placeAtEnd(tool, 11);
	await tool.run("insert.building-block", { name });
	expect(textsIn(tool).slice(10, 13)).toEqual([report.paragraph(11).text, heading, text]);
	expect(stylesIn(tool).slice(10, 13)).toEqual(["Normal", "Heading 2", "Normal"]);
});

test("press.quick-parts.replace", async () => {
	const { line, name, held, at } = lineAndBlock("press.quick-parts.replace");
	const other = line.word(1, at + 1).text;
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await selectText(tool, 1, held);
	await tool.run(SAVE, { name });
	await selectText(tool, 1, other);
	const lower = name.toLowerCase();
	await expect(tool.run(SAVE, { name: lower })).rejects.toThrow(
		`Do you want to redefine the building block ${name}?`,
	);
	expect(textsIn(tool)).toEqual([text]);
	await selectText(tool, 1, other);
	await tool.run(SAVE, { name: lower, replace: true });
	await placeAtEnd(tool, 1);
	await tool.run("insert.building-block", { name });
	expect(textAt(tool, 1)).toBe(`${text}${other}`);
});

test("press.quick-parts.manage", async () => {
	const { line, cast, name, held } = lineAndBlock("press.quick-parts.manage");
	const [renamed, typed] = [cast.next(), cast.next()];
	const text = line.paragraph(1).text;
	const tool = await openFile(line.file);
	await selectText(tool, 1, held);
	await tool.run(SAVE, { name });
	await placeAtEnd(tool, 1);
	await tool.run("insert.edit-building-block", { name, changes: { name: renamed } });
	const insert = () => tool.run("insert.building-block", { name: renamed });
	await insert();
	await tool.run("insert.delete-building-block", { name: renamed, confirm: true });
	expect(await problemAfter(tool, insert)).toBe(`There is no building block named ${renamed}.`);
	await placeAtEnd(tool, 1);
	await type(tool, ` ${typed}`);
	expect(await problemAfter(tool, () => tool.run("insert.autotext"))).toBe(
		"The text is not a building block's name.",
	);
	expect(textAt(tool, 1)).toBe(`${text}${held} ${typed}`);
});

test("press.quick-parts.property", async () => {
	const values = random("press.quick-parts.property");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const [title, second, third] = [cast.next(), cast.next(), cast.next()];
	const text = line.paragraph(1).text;
	// A space after the control's place, so that the second control stands clear of it.
	const bytes = writeDocx({ blocks: [`${text} `], title });
	const tool = await openFile({ name: line.file.name, bytes });
	const shown = () => tool.state().contentControls.map((control) => control.text);
	await place(tool, 1, text.length);
	await tool.run("insert.document-property", { property: "Title" });
	expect(shown()).toEqual([title]);
	expect(textAt(tool, 1)).toBe(`${text}${title} `);
	await tool.run("file.properties", { title: second });
	expect(shown()).toEqual([second]);
	await select(tool, { paragraph: 1, start: text.length, end: text.length + second.length });
	await type(tool, third);
	expect(shown()).toEqual([third]);
	const docx = await saveDocx(tool);
	expect(docx.properties["dc:title"]).toBe(third);
	expect(controlWith(docx, "w:dataBinding").element.attributes["w:xpath"]).toMatch(/title/);
	await placeAtEnd(tool, 1);
	await tool.run("insert.document-property", { property: "Subject" });
	expect(shown()).toEqual([third, "[Subject]"]);
	expect(textAt(tool, 1)).toBe(`${text}${third} [Subject]`);
});

test("press.quick-parts.settings", async () => {
	const { line, held } = lineAndBlock("press.quick-parts.settings");
	const tool = await openFile(line.file);
	await selectText(tool, 1, held);
	await expectSettings(tool, "press.quick-parts");
	expect(await dialogSettings(tool, SAVE)).toMatchObject({
		...{ gallery: "Quick Parts", category: "General", options: "Insert content only" },
	});
});
