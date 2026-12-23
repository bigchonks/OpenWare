import { expect, test } from "vitest";
import {
	expectCursor,
	expectSelected,
	makeDocument,
	paragraphAt,
	placeAtEnd,
	textAt,
	word,
} from "./support.ts";
import { openLine, runDisabled, selectWord, wordsWhere } from "./support-text.ts";

test("press.undo.typing", async () => {
	const { values, text, tool } = await openLine("press.undo.typing");
	const one = word(values);
	const two = word(values, [one]);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: ` ${one}` });
	await tool.run("text.type", { text: ` ${two}` });
	await tool.run("edit.undo");
	expect(textAt(tool, 1)).toBe(`${text} ${one}`);
	expectCursor(tool, 1, text.length + 1 + one.length);
	await tool.run("edit.redo");
	expect(textAt(tool, 1)).toBe(`${text} ${one} ${two}`);
	expect(tool.state().undo).toEqual(["Typing", "Typing"]);
});

test("press.undo.names", async () => {
	const { values, line, text, tool } = await openLine("press.undo.names");
	const chosen = line.word(1, values.int(2, 6));
	await selectWord(tool, chosen);
	await tool.run("text.bold");
	await tool.run("text.delete");
	expect(textAt(tool, 1)).not.toBe(text);
	expect(tool.state().undo).toEqual(["Delete", "Bold"]);
	await tool.run("edit.undo");
	await tool.run("edit.undo");
	expect(tool.state().undo).toEqual([]);
	expect(tool.state().redo).toEqual(["Bold", "Delete"]);
	expect(textAt(tool, 1)).toBe(text);
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold)).toEqual([]);
	expectSelected(tool, { paragraph: 1, start: chosen.start, end: chosen.end });
});

test("press.undo.list", async () => {
	const { values, line, tool } = await openLine("press.undo.list");
	const [first = 1, second = 2, third = 3] = values.shuffle([2, 3, 4, 5, 6]);
	const [bold, italic, underlined] = [first, second, third].map((at) => line.word(1, at));
	if (!bold || !italic || !underlined) throw new Error("The line is too short");
	await selectWord(tool, bold);
	await tool.run("text.bold");
	await selectWord(tool, italic);
	await tool.run("text.italic");
	await selectWord(tool, underlined);
	await tool.run("text.underline");
	expect(tool.state().undo).toEqual(["Underline", "Italic", "Bold"]);
	const looks = () => {
		const paragraph = paragraphAt(tool, 1);
		return {
			bold: wordsWhere(paragraph, (run) => run.bold),
			italic: wordsWhere(paragraph, (run) => run.italic),
			underlined: wordsWhere(paragraph, (run) => run.underline !== "none"),
		};
	};
	await tool.run("edit.undo-to", { step: 2 });
	expect(looks()).toEqual({ bold: [bold.text], italic: [], underlined: [] });
	await tool.run("edit.redo");
	expect(looks()).toEqual({ bold: [bold.text], italic: [italic.text], underlined: [] });
});

test("press.undo.repeat", async () => {
	const { line, words, tool } = await openLine("press.undo.repeat");
	await selectWord(tool, line.word(1, 2));
	await tool.run("text.bold");
	await selectWord(tool, line.word(1, 4));
	await tool.run("edit.repeat");
	await selectWord(tool, line.word(1, 6));
	await tool.run("edit.redo");
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold)).toEqual([
		words[1],
		words[3],
		words[5],
	]);
	expect(tool.state().undo).toEqual(["Bold", "Bold", "Bold"]);
});

test("press.undo.new-change", async () => {
	const { line, words, tool } = await openLine("press.undo.new-change");
	await selectWord(tool, line.word(1, 2));
	await tool.run("text.bold");
	await tool.run("edit.undo");
	await selectWord(tool, line.word(1, 4));
	await tool.run("text.italic");
	expect(tool.state().redo).toEqual([]);
	await selectWord(tool, line.word(1, 6));
	await tool.run("edit.redo");
	const paragraph = paragraphAt(tool, 1);
	expect(wordsWhere(paragraph, (run) => run.italic)).toEqual([words[3], words[5]]);
	expect(wordsWhere(paragraph, (run) => run.bold)).toEqual([]);
});

test("press.undo.empty", async () => {
	const { values, line, tool } = await openLine("press.undo.empty");
	const commands = ["edit.undo", "edit.redo", "edit.repeat"];
	const { body } = tool.state();
	for (const command of commands) {
		expect(tool.state().disabled).toContain(command);
		await runDisabled(tool, command);
		expect(tool.state().body).toEqual(body);
	}
	await selectWord(tool, line.word(1, 2));
	await tool.run("text.bold");
	expect(tool.state().disabled).not.toContain("edit.undo");
	await tool.open([makeDocument(values).file]);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(commands));
	expect(tool.state().undo).toEqual([]);
});
