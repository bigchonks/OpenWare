import { expect, test } from "vitest";
import { makeLine, openFile, type Press, paragraphAt, place, random, saveDocx } from "./support.ts";
import {
	formatted,
	hasValue,
	openLine,
	savedRuns,
	selectWord,
	stretches,
	variant,
	wordsWhere,
} from "./support-text.ts";

const saved = async (tool: Press) => paragraphAt(await saveDocx(tool), 1);

test("press.highlight.yellow", async () => {
	const { values, line, tool } = await openLine("press.highlight.yellow");
	const chosen = line.word(1, values.int(2, 6));
	await selectWord(tool, chosen);
	await tool.run("text.highlight", { colour: "Yellow" });
	const paragraph = await saved(tool);
	expect(stretches(paragraph, hasValue("w:highlight", "yellow"))).toEqual([
		[chosen.start, chosen.end],
	]);
	const others = paragraph.runs.filter((run) => !hasValue("w:highlight", "yellow")(run));
	const marks = others.map((run) => run.properties["w:highlight"]?.attributes["w:val"] ?? "none");
	expect(marks).toEqual(marks.map(() => "none"));
});

test("press.highlight.colours", async () => {
	const { values, line, tool } = await openLine("press.highlight.colours");
	const colours: [string, string][] = [
		["Bright Green", "green"],
		["Turquoise", "cyan"],
		["Pink", "magenta"],
		["Dark Yellow", "darkYellow"],
		["Grey -25%", "lightGray"],
	];
	const chosen = values.shuffle([1, 2, 3, 4, 5, 6, 7]).map((position) => line.word(1, position));
	const pairs = colours.flatMap(([colour, value], index) => {
		const on = chosen[index];
		return on === undefined ? [] : [{ colour, value, on }];
	});
	for (const { colour, on } of pairs) {
		await selectWord(tool, on);
		await tool.run("text.highlight", { colour });
	}
	const paragraph = await saved(tool);
	for (const { value, on } of pairs) {
		expect(wordsWhere(paragraph, hasValue("w:highlight", value)), value).toEqual([on.text]);
	}
});

test("press.highlight.remove", async () => {
	const values = random("press.highlight.remove");
	const line = makeLine(values);
	const from = values.int(2, 4);
	const [quick, brown, fox] = [from, from + 1, from + 2].map((at) => line.word(1, at));
	if (!quick || !brown || !fox) throw new Error("The line is too short");
	const on = { start: quick.start, end: fox.end };
	const text = formatted(line.paragraph(1).text, { on, as: { highlight: "yellow" } });
	const tool = await openFile(variant(line, { 1: { text } }));
	await selectWord(tool, brown);
	await tool.run("text.highlight", { colour: "No Colour" });
	const paragraph = await saved(tool);
	expect(wordsWhere(paragraph, hasValue("w:highlight", "yellow"))).toEqual([quick.text, fox.text]);
	for (const { properties } of savedRuns(paragraph, brown)) {
		const mark = properties["w:highlight"];
		expect(mark === undefined || mark.attributes["w:val"] === "none", "no highlight").toBe(true);
	}
});

test("press.highlight.clear", async () => {
	const values = random("press.highlight.clear");
	const line = makeLine(values);
	const on = line.word(1, values.int(2, 6));
	const as = { bold: true, highlight: "yellow" };
	const text = formatted(line.paragraph(1).text, { on, as });
	const tool = await openFile(variant(line, { 1: { text } }));
	await selectWord(tool, on);
	await tool.run("text.clear-formatting");
	const paragraph = await saved(tool);
	expect(savedRuns(paragraph, on).filter((run) => run.bold)).toEqual([]);
	expect(wordsWhere(paragraph, hasValue("w:highlight", "yellow"))).toEqual([on.text]);
});

test("press.highlight.pen", async () => {
	const { line, words, tool } = await openLine("press.highlight.pen");
	await place(tool, 1);
	await tool.run("text.highlight", { colour: "Turquoise" });
	await selectWord(tool, line.word(1, 2));
	await selectWord(tool, line.word(1, 5));
	expect(tool.state().highlighter).toBe("Turquoise");
	await tool.run("text.stop-highlighting");
	expect(tool.state().highlighter).toBeNull();
	await selectWord(tool, line.word(1, 7));
	expect(tool.state().disabled).toContain("text.stop-highlighting");
	expect(wordsWhere(await saved(tool), hasValue("w:highlight", "cyan"))).toEqual([
		words[1],
		words[4],
	]);
});
