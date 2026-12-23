import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectSelected,
	expectSettings,
	makeLine,
	openFile,
	openFixture,
	paragraphAt,
	place,
	problemAfter,
	random,
	saveDocx,
	textAt,
	textsIn,
} from "./support.ts";
import {
	formatted,
	makeDistinctLine,
	makeShared,
	openLine,
	sentence,
	variant,
	wordsWhere,
} from "./support-text.ts";

test("press.advanced-find.wildcards", async () => {
	const values = random("press.advanced-find.wildcards");
	const line = makeDistinctLine(values);
	const [first = "", second = "", third = "", ...rest] = line
		.paragraph(1)
		.words.map((each) => each.text);
	const target = line.word(1, values.int(4, 7));
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("edit.find-options", { wildcards: true });
	const args = { findWhat: `(${second}) (${third})`, replaceWith: "\\2 \\1" };
	expect(await tool.run("edit.replace-all", args)).toBe(1);
	expect(textAt(tool, 1)).toBe(sentence([first, third, second, ...rest]));
	await tool.run("edit.find", { findWhat: `<${target.text.charAt(0)}*>` });
	expectSelected(tool, { paragraph: 1, start: target.start, end: target.end });
});

test("press.advanced-find.special", async () => {
	const { values, line, text, tool } = await openLine("press.advanced-find.special");
	const position = values.int(2, 5);
	const [brown, fox] = [line.word(1, position), line.word(1, position + 1)];
	const start = fox.text.slice(0, 3);
	await place(tool, 1);
	const split = { findWhat: `${brown.text} `, replaceWith: `${brown.text}^p` };
	expect(await tool.run("edit.replace-all", split)).toBe(1);
	expect(textsIn(tool)).toEqual([text.slice(0, brown.end), text.slice(fox.start)]);
	await tool.run("edit.find", { findWhat: `^p${start}` });
	expectSelected(tool, { paragraph: 1, start: brown.end, to: 2, end: start.length });
	await place(tool, 1);
	expect(await tool.run("edit.replace-all", { findWhat: "^p", replaceWith: " " })).toBe(1);
	expect(textsIn(tool)).toEqual([text]);
});

test("press.advanced-find.format", async () => {
	const values = random("press.advanced-find.format");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const [first, second] = [line.word(1, values.int(2, 3)), line.word(1, values.int(5, 6))];
	const as = { bold: true };
	const bold = formatted(text, { on: first, as }, { on: second, as });
	const tool = await openFile(variant(line, { 1: { text: bold } }));
	await place(tool, 1);
	await tool.run("edit.find-format", { box: "find", font: { style: "Bold" } });
	const font = { style: "Italic", colour: "#FF0000" };
	await tool.run("edit.find-format", { box: "replace", font });
	expect(await tool.run("edit.replace-all", { findWhat: "", replaceWith: "" })).toBe(2);
	const paragraph = paragraphAt(tool, 1);
	expect(textAt(tool, 1)).toBe(text);
	const both = [first.text, second.text];
	expect(wordsWhere(paragraph, (run) => run.italic)).toEqual(both);
	expect(wordsWhere(paragraph, (run) => run.colour.hex === "#FF0000")).toEqual(both);
	expect(wordsWhere(paragraph, (run) => run.bold)).toEqual([]);
});

test("press.advanced-find.words", async () => {
	const values = random("press.advanced-find.words");
	const line = makeDistinctLine(values);
	const position = values.int(2, 5);
	const [quick, brown] = [line.word(1, position), line.word(1, position + 1)];
	const ick = { findWhat: quick.text.slice(2) };
	const tool = await openFile(line.file);
	await place(tool, 1);
	await tool.run("edit.find-options", { suffix: true });
	await tool.run("edit.find", ick);
	expectSelected(tool, { paragraph: 1, start: quick.start + 2, end: quick.end });
	await tool.run("edit.find-options", { suffix: false, prefix: true });
	expect(await problemAfter(tool, () => tool.run("edit.find", ick))).toBe(
		"The search item wasn't found.",
	);
	await tool.run("edit.find-options", { prefix: false, ignoreSpace: true });
	await tool.run("edit.find", { findWhat: quick.text + brown.text });
	expectSelected(tool, { paragraph: 1, start: quick.start, end: brown.end });
});

test("press.advanced-find.find-in", async () => {
	const { shared, file } = makeShared(random("press.advanced-find.find-in"));
	const cell = { table: 1, row: 2, column: 1 };
	const end = shared.length;
	const matches = [
		{ in: null, paragraph: 7, start: 0, to: 7, end },
		{ in: cell, paragraph: 1, start: 0, to: 1, end },
	];
	const tool = await openFile(file);
	expect(await tool.run("edit.reading-highlight", { findWhat: shared })).toBe(2);
	expect(tool.state().readingHighlight).toEqual(matches);
	expect(await tool.run("edit.find-in", { findWhat: shared, where: "Main Document" })).toBe(2);
	await tool.run("text.bold");
	const bold = [paragraphAt(tool, 7), paragraphAt(tool, 1, cell)].map((paragraph) =>
		wordsWhere(paragraph, (run) => run.bold),
	);
	expect(bold).toEqual([[shared], [shared]]);
	expect(tool.state().undo).toEqual(["Bold"]);
	expect(tool.state().readingHighlight).toEqual(matches);
	const saved = await saveDocx(tool);
	expect(descendants(saved.document, "w:highlight")).toEqual([]);
	await tool.run("edit.reading-highlight", { findWhat: shared, on: false });
	expect(tool.state().readingHighlight).toEqual([]);
});

test("press.advanced-find.settings", async () => {
	const tool = await openFixture("report.docx");
	await expectSettings(tool, "press.advanced-find");
	expect(await dialogSettings(tool, "edit.find-options")).toMatchObject({
		direction: "All",
		matchCase: false,
		wholeWords: false,
		wildcards: false,
		prefix: false,
		suffix: false,
		ignorePunctuation: false,
		ignoreSpace: false,
	});
});
