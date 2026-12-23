import { expect, test } from "vitest";
import { expectCursor, place, placeAtEnd, select, textAt, textsIn, word } from "./support.ts";
import { openLine, selectWord, typeEach } from "./support-text.ts";

const CODES = ["20AC", "03C0", "2192", "2260", "03A9", "221E"] as const;
const character = (code: string): string => String.fromCodePoint(Number.parseInt(code, 16));

test("press.special-typing.code", async () => {
	const { values, text, tool } = await openLine("press.special-typing.code");
	const code = values.pick(CODES);
	await placeAtEnd(tool, 1);
	await typeEach(tool, " ", code);
	for (const end of [character(code), code]) {
		await tool.run("text.toggle-character-code");
		expect(textAt(tool, 1)).toBe(`${text} ${end}`);
		expectCursor(tool, 1, text.length + 1 + end.length);
	}
});

test("press.special-typing.selected", async () => {
	const { values, line, text, tool } = await openLine("press.special-typing.selected");
	const { start } = line.word(1, values.int(2, 6));
	const code = text.charCodeAt(start).toString(16).toUpperCase().padStart(4, "0");
	const changed = text.slice(0, start) + code + text.slice(start + 1);
	const typed = values.pick(CODES);
	await select(tool, { paragraph: 1, start, end: start + 1 });
	await tool.run("text.toggle-character-code");
	expect(textAt(tool, 1)).toBe(changed);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: `U+${typed}` });
	await tool.run("text.toggle-character-code");
	expect(textAt(tool, 1)).toBe(changed + character(typed));
});

test("press.special-typing.overtype", async () => {
	const { values, line, text, tool } = await openLine("press.special-typing.overtype");
	const { start } = line.word(1, values.int(2, 6));
	const slow = word(values).slice(0, 4).toLowerCase();
	const [yes, hi] = [word(values), word(values)];
	const over = text.slice(0, start) + slow + text.slice(start + slow.length);
	await tool.run("file.options", { overtype: true });
	await place(tool, 1, start);
	await tool.run("text.type", { text: slow });
	expect(textAt(tool, 1)).toBe(over);
	await placeAtEnd(tool, 1);
	await tool.run("text.type", { text: yes });
	expect(textAt(tool, 1)).toBe(over + yes);
	await tool.run("file.options", { overtype: false });
	await place(tool, 1);
	await tool.run("text.type", { text: hi });
	expect(textAt(tool, 1)).toBe(hi + over + yes);
});

test("press.special-typing.overtype-selection", async () => {
	const { values, line, text, tool } = await openLine("press.special-typing.overtype-selection");
	const chosen = line.word(1, values.int(2, 6));
	const old = word(values).slice(0, 3).toLowerCase();
	await tool.run("file.options", { overtype: true });
	await selectWord(tool, chosen);
	await tool.run("text.type", { text: old });
	await tool.run("text.type", { text: "\n" });
	expect(textsIn(tool)).toEqual([text.slice(0, chosen.start) + old, text.slice(chosen.end)]);
});
