import { expect, test } from "vitest";
import { numbers, objectNamed, selectObjects, textOf } from "./support.ts";
import { boxOf, editAt, openMade, selectText, type Values, wordsOf } from "./support-text.ts";

/** A symbol to insert: its Unicode code point in hex, as the Character code box takes it, and the character. */
function symbolFor(values: Values): [string, string] {
	const code = values.pick([
		0x20ac, 0x00a9, 0x00ae, 0x2122, 0x00b1, 0x00b0, 0x00a7, 0x00b6, 0x2192, 0x03a9, 0x221e,
	]);
	return [code.toString(16).toUpperCase().padStart(4, "0"), String.fromCodePoint(code)];
}

test("slides.symbols.insert", async () => {
	const { values, deck, tool } = await openMade("slides.symbols.insert");
	const [hex, symbol] = symbolFor(values);
	await editAt(tool, 1, "Title 1");
	await tool.run("insert.symbol", { character: hex });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${deck.titles[0]}${symbol}`);
	expect(tool.state().recentSymbols[0]).toBe(symbol);
});

test("slides.symbols.selection", async () => {
	const { values, deck, tool } = await openMade("slides.symbols.selection");
	const [first, second] = wordsOf(deck.titles[0]);
	const [hex, symbol] = symbolFor(values);
	await selectText(tool, 1, "Title 1", [first.length + 1, first.length + 1 + second.length]);
	await tool.run("insert.symbol", { character: hex });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(`${first} ${symbol}`);
});

test("slides.symbols.ascii", async () => {
	const { values, deck, tool } = await openMade("slides.symbols.ascii");
	// Latin-1's printable characters past ASCII, the same in every code page the box might read, but the soft hyphen.
	const code = values.pick(numbers(161, 255).filter((each) => each !== 173));
	await editAt(tool, 1, "Title 1");
	await tool.run("insert.symbol", { character: String(code), from: "ASCII (decimal)" });
	expect(textOf(objectNamed(tool, "Title 1", 1))).toBe(
		`${deck.titles[0]}${String.fromCharCode(code)}`,
	);
});

test("slides.symbols.disabled", async () => {
	const { values, deck, tool } = await openMade("slides.symbols.disabled");
	const box = boxOf(deck);
	const [hex] = symbolFor(values);
	await selectObjects(tool, 3, box.name);
	expect(tool.state().disabled).toContain("insert.symbol");
	await tool.run("insert.symbol", { character: hex }).catch(() => undefined);
	expect(tool.state().disabled).toContain("insert.symbol");
	expect(textOf(objectNamed(tool, box.name, 3))).toBe(box.text);
});
