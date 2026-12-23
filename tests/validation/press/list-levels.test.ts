import { expect, test } from "vitest";
import {
	expectNear,
	makeDocument,
	makeLine,
	openFile,
	type Press,
	paragraphAt,
	paragraphsIn,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	TOLERANCE,
	textAt,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { labelsOf, levelsOf, numIdOf, openNumbered } from "./support-paragraph.ts";

const type = (tool: Press, text: string) => tool.run("text.type", { text });

function expectLeft(tool: Press, number: number, points: number): void {
	const { left } = paragraphAt(tool, number).indent;
	expectNear(left, points, TOLERANCE.length, `the left indent of paragraph ${number}`);
}

test("press.list-levels.tab", async () => {
	const { tool, report } = await openNumbered(random("press.list-levels.tab"));
	const { text } = report.paragraph(8);
	await type(tool, "\t");
	expect(levelsOf(tool, 7, 8, 9)).toEqual([1, 2, 1]);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "a.", "2."]);
	expectLeft(tool, 8, 72);
	await tool.run("paragraph.decrease-level");
	expect(levelsOf(tool, 7, 8, 9)).toEqual([1, 1, 1]);
	expect(labelsOf(tool, 7, 8, 9)).toEqual(["1.", "2.", "3."]);
	expect(textAt(tool, 8)).toBe(text);
	await place(tool, 8, 2);
	await type(tool, "\t");
	expect(textAt(tool, 8)).toBe(`${text.slice(0, 2)}\t${text.slice(2)}`);
	expect(levelsOf(tool, 8)).toEqual([1]);
});

test("press.list-levels.restart", async () => {
	const values = random("press.list-levels.restart");
	const words: string[] = [];
	for (let i = 0; i < 5; i++) words.push(word(values, words));
	// Level 2 for two items next to each other and one apart from them, as Two, Three and Five are.
	const pattern = values.pick([
		{ inner: [2, 3, 5], labels: ["1.", "a.", "b.", "2.", "a."] },
		{ inner: [2, 4, 5], labels: ["1.", "a.", "2.", "a.", "b."] },
	]);
	const tool = await openFile({ name: "items.docx", bytes: writeDocx({ blocks: words }) });
	await select(tool, { paragraph: 1, start: 0, to: 5 });
	await tool.run("paragraph.numbering", { style: "1. 2. 3." });
	expect(labelsOf(tool, 1, 2, 3, 4, 5)).toEqual(["1.", "2.", "3.", "4.", "5."]);
	for (const number of pattern.inner) {
		await place(tool, number);
		await tool.run("paragraph.increase-level");
	}
	expect(labelsOf(tool, 1, 2, 3, 4, 5)).toEqual(pattern.labels);
	const docx = await saveDocx(tool);
	expect(levelsOf(docx, 1, 2, 3, 4, 5)).toEqual(
		[1, 2, 3, 4, 5].map((number) => (pattern.inner.includes(number) ? 2 : 1)),
	);
	expect(new Set([1, 2, 3, 4, 5].map((number) => numIdOf(docx, number))).size).toBe(1);
});

test("press.list-levels.bullets", async () => {
	const tool = await openFile(makeDocument(random("press.list-levels.bullets")).file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	for (const [command, label, level] of [
		["paragraph.increase-indent", "o", 2],
		["paragraph.increase-indent", "▪", 3],
		["paragraph.decrease-indent", "o", 2],
	] as const) {
		await tool.run(command);
		expect(labelsOf(tool, 7, 8, 9)).toEqual([label, label, label]);
		expect(levelsOf(tool, 7, 8, 9)).toEqual([level, level, level]);
	}
	for (const number of [7, 8, 9]) expectLeft(tool, number, 72);
});

test("press.list-levels.choose", async () => {
	const values = random("press.list-levels.choose");
	const tool = await openFile(makeDocument(values).file);
	await place(tool, 9);
	await tool.run("list.level", { level: 9 });
	expect(levelsOf(tool, 7, 8, 9)).toEqual([1, 1, 9]);
	expectLeft(tool, 9, 324);
	await type(tool, "\t").catch(() => undefined);
	expect(levelsOf(tool, 9)).toEqual([9]);
	expectLeft(tool, 9, 324);
	const level = values.int(10, 50);
	expect(await problemAfter(tool, () => tool.run("list.level", { level }))).toBe(
		"Level must be between 1 and 9.",
	);
	expect(levelsOf(tool, 7, 8, 9)).toEqual([1, 1, 9]);
});

test("press.list-levels.enter", async () => {
	const report = makeDocument(random("press.list-levels.enter"));
	const tool = await openFile(report.file);
	await place(tool, 9);
	await tool.run("list.level", { level: 2 });
	await placeAtEnd(tool, 9);
	for (const level of [2, 1, null]) {
		await type(tool, "\n");
		expect(paragraphsIn(tool)).toHaveLength(12);
		expect(levelsOf(tool, 9, 10)).toEqual([2, level]);
	}
	expect(paragraphAt(tool, 10).style).toBe("Normal");
	expect(textsIn(tool).slice(8, 11)).toEqual([
		report.paragraph(9).text,
		"",
		report.paragraph(10).text,
	]);
});

test("press.list-levels.normal-style", async () => {
	const tool = await openFile(makeLine(random("press.list-levels.normal-style")).file);
	const level = () => tool.run("list.level", { level: 2 });
	await place(tool, 1);
	await tool.run("file.options", { normalForLists: true });
	expect(tool.state().disabled).toEqual(
		expect.arrayContaining(["list.level", "paragraph.increase-level", "paragraph.decrease-level"]),
	);
	await level().catch(() => undefined);
	expect(paragraphAt(tool, 1)).toMatchObject({ style: "Normal", list: null });
	await tool.run("paragraph.bullets");
	await level();
	expect(paragraphAt(tool, 1)).toMatchObject({
		...{ style: "Normal", list: { label: "o", level: 2 } },
	});
	expectLeft(tool, 1, 72);
});
