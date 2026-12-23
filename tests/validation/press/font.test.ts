import { expect, test } from "vitest";
import {
	makeDocument,
	makeShapes,
	numberAt,
	OPENWARE,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	problemAfter,
	random,
	runsBetween,
	saveDocx,
	select,
	selectObjects,
	stylesIn,
	textAt,
	word,
} from "./support.ts";
import {
	formatted,
	has,
	hasValue,
	openLine,
	runDisabled,
	savedRuns,
	selectWord,
	stretches,
	variant,
	wordsWhere,
} from "./support-text.ts";

test("press.font.styles", async () => {
	const { values, line, tool } = await openLine("press.font.styles");
	const chosen = line.word(1, values.int(2, 6));
	const only = [[chosen.start, chosen.end]];
	await selectWord(tool, chosen);
	for (const command of ["bold", "strikethrough", "superscript", "subscript"]) {
		await tool.run(`text.${command}`);
	}
	const saved = paragraphAt(await saveDocx(tool), 1);
	expect(stretches(saved, has("w:b"))).toEqual(only);
	expect(stretches(saved, has("w:strike"))).toEqual(only);
	expect(stretches(saved, hasValue("w:vertAlign", "subscript"))).toEqual(only);
	expect(stretches(saved, hasValue("w:vertAlign", "superscript"))).toEqual([]);
	await tool.run("text.bold");
	const last = paragraphAt(tool, 1);
	expect(stretches(last, (run) => run.bold)).toEqual([]);
	expect(stretches(last, (run) => run.strike === "single")).toEqual(only);
});

test("press.font.sizes", async () => {
	const { values, line, text, tool } = await openLine("press.font.sizes");
	const chosen = line.word(1, values.int(2, 6));
	await selectWord(tool, chosen);
	const expectSize = (size: number) => {
		const paragraph = paragraphAt(tool, 1);
		expect(stretches(paragraph, (run) => run.size === size)).toEqual([[chosen.start, chosen.end]]);
		expect(stretches(paragraph, (run) => run.size === 12)).toEqual([
			[0, chosen.start],
			[chosen.end, text.length],
		]);
	};
	const steps: [string, number][] = [
		["text.increase-size", 14],
		["text.increase-point", 15],
		["text.decrease-size", 14],
		["text.decrease-point", 13],
	];
	for (const [command, size] of steps) {
		await tool.run(command);
		expectSize(size);
	}
	await tool.run("text.font-size", { size: 72 });
	expectSize(72);
	await tool.run("text.increase-size");
	expectSize(80);
	for (const run of savedRuns(paragraphAt(await saveDocx(tool), 1), chosen)) {
		expect(numberAt(run.properties["w:sz"], "w:val")).toBe(160);
	}
});

test("press.font.font-colour", async () => {
	const { values, line, tool } = await openLine("press.font.font-colour");
	const position = values.int(2, 5);
	const [brown, fox] = [line.word(1, position), line.word(1, position + 1)];
	const accent = values.pick([1, 2, 3, 4, 5, 6] as const);
	await selectWord(tool, brown, 1, fox);
	await tool.run("text.font", { font: "Liberation Serif" });
	await tool.run("text.font-size", { size: 10.5 });
	await tool.run("text.font-colour");
	await selectWord(tool, fox);
	await tool.run("text.font-colour", { colour: `Accent ${accent}` });
	expect(tool.state().fontBoxes.font).toBe("Liberation Serif");
	const saved = paragraphAt(await saveDocx(tool), 1);
	for (const run of savedRuns(saved, { start: brown.start, end: fox.end })) {
		expect(run.properties["w:rFonts"]?.attributes).toMatchObject({
			"w:ascii": "Liberation Serif",
			"w:hAnsi": "Liberation Serif",
		});
		expect(numberAt(run.properties["w:sz"], "w:val")).toBe(21);
	}
	const colours = (on: typeof brown) => [
		...new Set(savedRuns(saved, on).map((run) => `${run.colour.theme} ${run.colour.hex}`)),
	];
	expect(colours(brown)).toEqual(["null #FF0000"]);
	expect(colours(fox)).toEqual([`Accent ${accent} ${OPENWARE.colours[`accent${accent}`]}`]);
});

test("press.font.cursor", async () => {
	const { values, line, text, tool } = await openLine("press.font.cursor");
	const inside = line.word(1, values.int(2, 6));
	const typed = ` ${word(values)}`;
	await place(tool, 1, inside.start + values.int(1, 5));
	await tool.run("text.bold");
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold)).toEqual([inside.text]);
	await placeAtEnd(tool, 1);
	await tool.run("text.italic");
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 1)).toBe(text + typed);
	expect(stretches(paragraphAt(tool, 1), (run) => run.italic)).toEqual([
		[text.length, text.length + typed.length],
	]);
	expect(wordsWhere(paragraphAt(tool, 1), (run) => run.bold)).toEqual([inside.text]);
});

test("press.font.clear", async () => {
	const values = random("press.font.clear");
	const report = makeDocument(values);
	const [heading, line, background] = [2, 3, 4].map((number) => report.paragraph(number).text);
	const quick = report.word(3, values.int(2, 8));
	const text = formatted(line ?? "", { on: quick, as: { bold: true, italic: true } });
	const italic = [{ text: heading ?? "", italic: true }];
	const tool = await openFile(variant(report, { 2: { text: italic }, 3: { text } }));
	await selectWord(tool, quick, 3);
	await tool.run("text.clear-formatting");
	await select(tool, { paragraph: 2, start: 0, end: heading?.length ?? 0 });
	await tool.run("text.reset-character");
	await place(tool, 4, values.int(1, 5));
	await tool.run("text.clear-formatting");
	for (const number of [2, 3]) {
		expect(wordsWhere(paragraphAt(tool, number), (run) => run.italic)).toEqual([]);
	}
	expect(wordsWhere(paragraphAt(tool, 3), (run) => run.bold)).toEqual([]);
	expect([2, 3, 4].map((number) => textAt(tool, number))).toEqual([heading, line, background]);
	expect(stylesIn(tool).slice(1, 4)).toEqual(["Heading 1", "Normal", "Normal"]);
});

test("press.font.limits", async () => {
	const drawing = makeShapes(random("press.font.limits"));
	const box = { object: "Text Box 3" };
	const tool = await openFile(drawing.file);
	await selectObjects(tool, "Rectangle 1");
	const { disabled } = tool.state();
	expect(disabled).toEqual(expect.arrayContaining(["text.bold", "text.increase-size"]));
	expect(disabled).not.toContain("text.font");
	await runDisabled(tool, "text.bold");
	await selectObjects(tool, "Text Box 3");
	await tool.run("text.bold");
	expect(wordsWhere(paragraphAt(tool, 1, box), (run) => run.bold)).toEqual([drawing.note]);
	expect(await problemAfter(tool, () => tool.run("text.font-size", { size: 1639 }))).toBe(
		"The number must be between 1 and 1638.",
	);
	const runs = runsBetween(paragraphAt(tool, 1, box), 0, drawing.note.length);
	expect([...new Set(runs.map((run) => run.size))]).toEqual([12]);
});
