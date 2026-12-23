import { expect, test } from "vitest";
import { openFile, placeAtEnd, random, select, textAt, word, writeDocx } from "./support.ts";
import { openLine, runDisabled, selectWord } from "./support-text.ts";

/** A made line with two of its words copied in turn and the cursor at its end. */
async function withTwoCopied(id: string) {
	const { values, line, text, tool } = await openLine(id);
	const [first, second] = [line.word(1, values.int(2, 3)), line.word(1, values.int(4, 6))];
	for (const each of [first, second]) {
		await selectWord(tool, each);
		await tool.run("edit.copy");
	}
	await placeAtEnd(tool, 1);
	return { text, tool, first: first.text, second: second.text };
}

test("press.clipboard-pane.items", async () => {
	const { text, tool, first, second } = await withTwoCopied("press.clipboard-pane.items");
	await tool.run("view.clipboard-pane");
	expect(tool.state().taskPane).toBe("Clipboard");
	expect(tool.state().clipboard).toEqual([
		{ kind: "text", text: second },
		{ kind: "text", text: first },
	]);
	await tool.run("edit.paste-item", { item: 2 });
	expect(textAt(tool, 1)).toBe(`${text}${first}`);
});

test("press.clipboard-pane.paste-all", async () => {
	const { text, tool, first, second } = await withTwoCopied("press.clipboard-pane.paste-all");
	await tool.run("edit.paste-all");
	expect(textAt(tool, 1)).toBe(`${text}${first} ${second}`);
	await tool.run("edit.undo");
	expect(textAt(tool, 1)).toBe(text);
});

test("press.clipboard-pane.limit", async () => {
	const values = random("press.clipboard-pane.limit");
	const from = values.int(1, 900);
	const numbers = Array.from({ length: 25 }, (_, index) => String(from + index));
	const name = `${word(values).toLowerCase()}.docx`;
	const tool = await openFile({ name, bytes: writeDocx({ blocks: numbers }) });
	for (const [index, number] of numbers.entries()) {
		await select(tool, { paragraph: index + 1, start: 0, end: number.length });
		await tool.run("edit.copy");
	}
	await tool.run("view.clipboard-pane", { on: true });
	expect(tool.state().clipboard.map((item) => item.text)).toEqual(numbers.slice(1).reverse());
});

test("press.clipboard-pane.clear", async () => {
	const { text, tool, first } = await withTwoCopied("press.clipboard-pane.clear");
	await tool.run("edit.delete-clipboard-item", { item: 1 });
	await tool.run("edit.paste");
	expect(textAt(tool, 1)).toBe(`${text}${first}`);
	await tool.run("edit.clear-clipboard");
	expect(tool.state().clipboard).toEqual([]);
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["edit.paste-all", "edit.clear-clipboard"]),
	);
	await runDisabled(tool, "edit.paste-all");
	expect(textAt(tool, 1)).toBe(`${text}${first}`);
});
