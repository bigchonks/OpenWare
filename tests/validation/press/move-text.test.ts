import { expect, test } from "vitest";
import { place, textAt, textsIn } from "./support.ts";
import {
	inserted,
	openLine,
	openReport,
	runDisabled,
	selectWord,
	sentence,
	without,
} from "./support-text.ts";

test("press.move-text.move", async () => {
	const { values, line, text, words, tool } = await openLine("press.move-text.move");
	const position = values.int(5, 6);
	const [copied, moved] = [line.word(1, 4), line.word(1, position)];
	const before = values.int(2, 3);
	const offset = line.word(1, before).start;
	await selectWord(tool, copied);
	await tool.run("edit.copy");
	await selectWord(tool, moved);
	await tool.run("edit.move-text");
	expect(tool.state().placeQuestion).toBe("Move to where?");
	expect(textAt(tool, 1)).toBe(text);
	await tool.run("edit.move-text", { paragraph: 1, offset });
	expect(textAt(tool, 1)).toBe(
		sentence(inserted(without(words, position - 1), before - 1, moved.text)),
	);
	expect(tool.state().placeQuestion).toBeNull();
	expect(tool.state().clipboard.map((item) => item.text)).toEqual([copied.text]);
});

test("press.move-text.exact", async () => {
	const { values, line, text, tool } = await openLine("press.move-text.exact");
	const moved = line.word(1, values.int(4, 6));
	const offset = line.word(1, values.int(2, 3)).start;
	await tool.run("file.options", { smartCutPaste: false });
	await selectWord(tool, moved);
	await tool.run("edit.move-text", { paragraph: 1, offset });
	expect(textAt(tool, 1)).toBe(
		text.slice(0, offset) + moved.text + text.slice(offset, moved.start) + text.slice(moved.end),
	);
});

test("press.move-text.copy", async () => {
	const { values, report, tool } = await openReport("press.move-text.copy");
	const copied = report.word(3, values.int(2, 8));
	const [third, fifth] = [report.paragraph(3).text, report.paragraph(5).text];
	await selectWord(tool, copied, 3);
	await tool.run("edit.copy-text");
	await tool.run("edit.copy-text", { paragraph: 5, offset: fifth.length });
	expect(textAt(tool, 5)).toBe(`${fifth}${copied.text}`);
	expect(textAt(tool, 3)).toBe(third);
});

test("press.move-text.spike", async () => {
	const { line, words, tool } = await openLine("press.move-text.spike");
	const [first, copied, second] = [line.word(1, 2), line.word(1, 4), line.word(1, 6)];
	await selectWord(tool, copied);
	await tool.run("edit.copy");
	await selectWord(tool, first);
	await tool.run("edit.spike");
	const left = without(words, 1);
	const start = left.slice(0, 4).join(" ").length + 1;
	await selectWord(tool, { ...second, start, end: start + second.text.length });
	await tool.run("edit.spike");
	expect(tool.state().spike).toEqual([first.text, second.text]);
	await place(tool, 1);
	await tool.run("edit.insert-spike");
	expect(textsIn(tool)).toEqual([first.text, second.text, sentence(without(left, 4))]);
	expect(tool.state().spike).toEqual([]);
	expect(tool.state().clipboard.map((item) => item.text)).toEqual([copied.text]);
});

test("press.move-text.disabled", async () => {
	const { values, line, text, tool } = await openLine("press.move-text.disabled");
	const commands = ["edit.move-text", "edit.copy-text", "edit.spike", "edit.insert-spike"];
	await place(tool, 1, line.word(1, values.int(1, 7)).start);
	expect(tool.state().disabled).toEqual(expect.arrayContaining(commands));
	for (const command of commands) {
		await runDisabled(tool, command);
		expect(tool.state().placeQuestion).toBeNull();
	}
	expect(textsIn(tool)).toEqual([text]);
	expect(tool.state().undo).toEqual([]);
});
