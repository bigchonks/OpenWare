import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	dialogSettings,
	expectSettings,
	type MadeReport,
	makeDocument,
	makeShapes,
	openFile,
	place,
	problemAfter,
	random,
	select,
	selectObjects,
	tableAt,
	tableTexts,
	textsIn,
	word,
	writeDocx,
} from "./support.ts";
import { labelsOf } from "./support-paragraph.ts";

/** Made-up words in the order of the alphabet: each a capital and small letters, so any alphabet of the Latin letters gives the same. */
const inOrder = (words: readonly string[]) => [...words].sort();

/** `count` made-up words, none twice, in the order of the alphabet. */
function wordsInOrder(values: Random, count: number): string[] {
	const words: string[] = [];
	for (let i = 0; i < count; i++) words.push(word(values, words));
	return inOrder(words);
}

const documentOf = (blocks: readonly string[]) => ({
	name: "sort.docx",
	bytes: writeDocx({ blocks }),
});

/** A made document like report.docx for which `fits` holds, so that sorting it changes something. */
function makeUntil(values: Random, fits: (report: MadeReport) => boolean): MadeReport {
	let report = makeDocument(values);
	while (!fits(report)) report = makeDocument(values);
	return report;
}

const itemsOf = (report: MadeReport) => report.list.map((n) => report.paragraph(n).text);
const isSorted = (items: readonly string[]) => inOrder(items).join() === items.join();

test("press.sort.list", async () => {
	const values = random("press.sort.list");
	const report = makeUntil(values, (made) => !isSorted(itemsOf(made)));
	const items = inOrder(itemsOf(report));
	const old = report.paragraphs.map((paragraph) => paragraph.text);
	const expected = (list: readonly string[]) => [...old.slice(0, 6), ...list, ...old.slice(9)];
	const tool = await openFile(report.file);
	await place(tool, 8, 1);
	expect(await tool.run("format.sort", {})).toBe(3);
	expect(textsIn(tool)).toEqual(expected(items));
	await place(tool, 8, 1);
	expect(await tool.run("format.sort", { order: "Descending" })).toBe(3);
	expect(textsIn(tool)).toEqual(expected([...items].reverse()));
	expect(labelsOf(tool, 6, 7, 8, 9, 10)).toEqual([null, "•", "•", "•", null]);
});

test("press.sort.numbers", async () => {
	const values = random("press.sort.numbers");
	const thing = () => word(values).toLowerCase();
	const [small, middle, large] = [
		`${values.int(2, 9)} ${thing()}`,
		`${values.int(15, 19)} ${thing()}`,
		`${values.int(100, 149)} ${thing()}`,
	];
	const tool = await openFile(documentOf([middle, small, large]));
	const sort = async (type: string) => {
		await select(tool, { paragraph: 1, start: 0, to: 3 });
		await tool.run("format.sort", { sortBy: "Paragraphs", type });
		return textsIn(tool);
	};
	expect(await sort("Text")).toEqual([large, middle, small]);
	expect(await sort("Number")).toEqual([small, middle, large]);
});

test("press.sort.fields", async () => {
	const values = random("press.sort.fields");
	const [early = "", late = ""] = wordsInOrder(values, 2);
	const [first = "", second = "", third = ""] = wordsInOrder(values, 3);
	const tool = await openFile(
		documentOf([`${late}, ${third}`, `${early}, ${second}`, `${late}, ${first}`]),
	);
	await select(tool, { paragraph: 1, start: 0, to: 3 });
	await tool.run("format.sort", {
		...{ separator: "Commas", sortBy: "Field 1", type: "Text", order: "Ascending" },
		thenBy: [{ sortBy: "Field 2", type: "Text", order: "Ascending" }],
	});
	expect(textsIn(tool)).toEqual([`${early}, ${second}`, `${late}, ${first}`, `${late}, ${third}`]);
});

test("press.sort.table", async () => {
	const values = random("press.sort.table");
	const report = makeUntil(values, ({ table }) => Number(table[1]?.[1]) < Number(table[2]?.[1]));
	const [header = [], low = [], high = []] = report.table;
	const tool = await openFile(report.file);
	await place(tool, 1, 0, { table: 1, row: 2, column: 1 });
	const settings = { sortBy: header[1], type: "Number", order: "Descending", header: "Header row" };
	expect(await tool.run("format.sort", settings)).toBe(2);
	expect(tableTexts(tableAt(tool, 1))).toEqual([header, high, low]);
});

test("press.sort.problem", async () => {
	const values = random("press.sort.problem");
	const report = makeUntil(values, (made) => !isSorted(itemsOf(made)));
	const field = `Field ${values.int(3, 9)}`;
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 7, start: 0, to: 9 });
	expect(await problemAfter(tool, () => tool.run("format.sort", { sortBy: field }))).toBe(
		`There is no ${field} to sort by.`,
	);
	expect(textsIn(tool).slice(6, 9)).toEqual(itemsOf(report));
	await tool.open([makeShapes(values).file]);
	await selectObjects(tool, "Rectangle 1");
	expect(tool.state().disabled).toContain("format.sort");
});

test("press.sort.settings", async () => {
	const report = makeDocument(random("press.sort.settings"));
	const tool = await openFile(report.file);
	await place(tool, 8, 1);
	await expectSettings(tool, "press.sort");
	expect(await dialogSettings(tool, "format.sort")).toMatchObject({
		...{ sortBy: "Paragraphs", type: "Text", order: "Ascending", header: "No header row" },
	});
});
