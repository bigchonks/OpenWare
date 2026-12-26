import { expect, test } from "vitest";
import {
	expectSelected,
	makeLine,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	saveDocx,
	select,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { formatted, has, openLine, selectWord, stretches, variant } from "./support-text.ts";

const swap = (text: string): string =>
	[...text]
		.map((letter) =>
			letter === letter.toUpperCase() ? letter.toLowerCase() : letter.toUpperCase(),
		)
		.join("");

test("press.text-case.upper", async () => {
	const { values, line, text, tool } = await openLine("press.text-case.upper");
	const { start, end, ...chosen } = line.word(1, values.int(2, 6));
	await selectWord(tool, { ...chosen, start, end });
	await tool.run("text.change-case", { case: "upper" });
	const saved = paragraphAt(await saveDocx(tool), 1);
	expect(saved.text).toBe(text.slice(0, start) + chosen.text.toUpperCase() + text.slice(end));
	expect(stretches(saved, has("w:caps"))).toEqual([]);
	expectSelected(tool, { paragraph: 1, start, end });
});

test("press.text-case.word", async () => {
	const { values, line, text, tool } = await openLine("press.text-case.word");
	const inside = line.word(1, values.int(2, 6));
	const upper = text.slice(0, inside.start) + inside.text.toUpperCase() + text.slice(inside.end);
	await place(tool, 1, inside.start + values.int(1, 5));
	await tool.run("text.change-case", { case: "upper" });
	expect(textAt(tool, 1)).toBe(upper);
	await placeAtEnd(tool, 1);
	await tool.run("text.change-case", { case: "upper" });
	expect(textAt(tool, 1)).toBe(upper);
});

test("press.text-case.forms", async () => {
	const values = random("press.text-case.forms");
	const [good = "", news = "", see = "", you = "", soon = ""] = [1, 2, 3, 4, 5].map(() =>
		word(values),
	);
	const text = `${`${good} ${news}. ${see}`.toUpperCase()} ${`${you} ${soon}`.toLowerCase()}`;
	const capitals = `${good} ${news}. ${see} ${you} ${soon}`;
	const sentences = `${good} ${news.toLowerCase()}. ${see} ${you.toLowerCase()} ${soon.toLowerCase()}`;
	const name = `${word(values).toLowerCase()}.docx`;
	const tool = await openFile({ name, bytes: writeDocx({ blocks: [text] }) });
	const forms: [string, string][] = [
		["sentence", sentences],
		["capitalise", capitals],
		["toggle", swap(capitals)],
		["lower", text.toLowerCase()],
	];
	for (const [form, expected] of forms) {
		await select(tool, { paragraph: 1, start: 0, end: text.length });
		await tool.run("text.change-case", { case: form });
		expect(textsIn(tool), form).toEqual([expected]);
	}
});

test("press.text-case.cycle", async () => {
	const values = random("press.text-case.cycle");
	const line = makeLine(values);
	const { text } = line.paragraph(1);
	const from = values.int(2, 5);
	const [first, last] = [line.word(1, from), line.word(1, from + 1)];
	const on = { start: first.start, end: last.end };
	const bold = formatted(text, { on, as: { bold: true } });
	const tool = await openFile(variant(line, { 1: { text: bold } }));
	const both = text.slice(on.start, on.end);
	const capital = (letters: string) => letters.charAt(0).toUpperCase() + letters.slice(1);
	await selectWord(tool, first, 1, last);
	for (const expected of [both.split(" ").map(capital).join(" "), both.toUpperCase(), both]) {
		await tool.run("text.cycle-case");
		expect(textAt(tool, 1)).toBe(text.slice(0, on.start) + expected + text.slice(on.end));
		expect(stretches(paragraphAt(tool, 1), (run) => run.bold)).toEqual([[on.start, on.end]]);
		expectSelected(tool, { paragraph: 1, ...on });
	}
	// A capital on the second word alone is none of the cases in turn, so it goes to small letters.
	await selectWord(tool, last);
	await tool.run("text.change-case", { case: "capitalise" });
	await selectWord(tool, first, 1, last);
	await tool.run("text.cycle-case");
	expect(textAt(tool, 1)).toBe(text);
});

test("press.text-case.sentence-cycle", async () => {
	const { text, tool } = await openLine("press.text-case.sentence-cycle");
	await select(tool, { paragraph: 1, start: 0, end: text.length });
	for (const expected of [text.toUpperCase(), text.toLowerCase(), text, text.toUpperCase()]) {
		await tool.run("text.cycle-case");
		expect(textAt(tool, 1)).toBe(expected);
	}
});
