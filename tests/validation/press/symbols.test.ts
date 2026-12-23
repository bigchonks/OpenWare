import { expect, test } from "vitest";
import {
	descendants,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	saveDocx,
	textAt,
} from "./support.ts";
import { openLine, selectWord } from "./support-text.ts";

test("press.symbols.euro", async () => {
	const { values, text, tool } = await openLine("press.symbols.euro");
	const at = values.int(1, text.length - 1);
	await place(tool, 1, at);
	await tool.run("insert.symbol", { character: "20AC" });
	expect(textAt(tool, 1)).toBe(`${text.slice(0, at)}€${text.slice(at)}`);
});

test("press.symbols.dialog", async () => {
	const { values, line, text, tool } = await openLine("press.symbols.dialog");
	const chosen = line.word(1, values.int(2, 6));
	await selectWord(tool, chosen);
	await tool.run("insert.symbol", { character: "03C0" });
	await tool.run("insert.symbol", { character: "177", from: "ASCII (decimal)" });
	expect(textAt(tool, 1)).toBe(`${text.slice(0, chosen.start)}π±${text.slice(chosen.end)}`);
	expect(tool.state().recentSymbols.slice(0, 2)).toEqual(["±", "π"]);
});

test("press.symbols.font", async () => {
	const { text, tool } = await openLine("press.symbols.font");
	await placeAtEnd(tool, 1);
	await tool.run("insert.symbol", { character: "2192", font: "Noto Sans" });
	const { runs } = paragraphAt(tool, 1);
	expect(textAt(tool, 1)).toBe(`${text}\u2192`);
	expect(runs.filter((run) => run.font === "Noto Sans").map((run) => run.text)).toEqual(["\u2192"]);
	const problem = await problemAfter(tool, () =>
		tool.run("insert.symbol", { character: "110000", from: "Unicode (hex)" }),
	);
	expect(problem).toBe("There is no character with the code 110000.");
	expect(textAt(tool, 1)).toBe(`${text}\u2192`);
});

test("press.symbols.special", async () => {
	const { text, tool } = await openLine("press.symbols.special");
	const names = [
		"Nonbreaking Space",
		"Section",
		"Nonbreaking Hyphen",
		"Optional Hyphen",
		"Ellipsis",
	];
	await placeAtEnd(tool, 1);
	for (const name of names) await tool.run("insert.special-character", { name });
	const expected = `${text}\u00A0§\u2011\u00AD\u2026`;
	expect(textAt(tool, 1)).toBe(expected);
	const saved = await saveDocx(tool);
	expect(textAt(saved, 1)).toBe(expected);
	for (const name of ["w:noBreakHyphen", "w:softHyphen"]) {
		expect(descendants(saved.document, name), name).toHaveLength(1);
	}
});
