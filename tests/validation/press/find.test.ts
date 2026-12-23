import { expect, test } from "vitest";
import {
	expectSelected,
	makeChapters,
	makeDocument,
	openFile,
	place,
	problemAfter,
	random,
	select,
	stylesIn,
	tableAt,
	tableTexts,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { makeShared, openReport, selectWord, variant } from "./support-text.ts";

const NOT_FOUND = "The search item wasn't found.";
/** Row 2, column 1 of Table 1, which holds the word paragraph 7 of a makeShared document does. */
const NORTH = { table: 1, row: 2, column: 1 };

/** A document like report.docx whose paragraph 5 starts with the word that is all of paragraph 6, as Results does. */
function makeResults(id: string) {
	const values = random(id);
	const report = makeDocument(values);
	const results = report.paragraph(6).text;
	const rest = report.paragraph(5).text.toLowerCase();
	const file = variant(report, { 5: { text: `${results} ${rest}` } });
	return { file, results, rest, outcomes: word(values, [results]) };
}

test("press.find.pane", async () => {
	const values = random("press.find.pane");
	const book = makeChapters(values, values.int(4, 6));
	const found = Array.from({ length: book.count }, (_, index) => {
		const paragraph = 4 * index + 3;
		const start = book.paragraph(paragraph).text.indexOf(book.shared);
		return { in: null, paragraph, start, to: paragraph, end: start + book.shared.length };
	});
	const [first, second] = found;
	const last = found.at(-1);
	if (!first || !second || !last) throw new Error("The document has too few chapters");
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("edit.find-pane");
	expect(await tool.run("edit.search", { text: book.shared })).toBe(book.count);
	expect(tool.state().search).toMatchObject({ open: true, results: found });
	expectSelected(tool, first);
	await tool.run("edit.search-next");
	expectSelected(tool, second);
	await tool.run("edit.search-previous");
	expectSelected(tool, first);
	await tool.run("edit.search-previous");
	expectSelected(tool, last);
});

test("press.find.next", async () => {
	const { shared, file } = makeShared(random("press.find.next"));
	const tool = await openFile(file);
	const find = () => tool.run("edit.find", { findWhat: shared.toLowerCase() });
	await place(tool, 1);
	await find();
	expectSelected(tool, { paragraph: 7, start: 0, end: shared.length });
	await find();
	expectSelected(tool, { in: NORTH, paragraph: 1, start: 0, end: shared.length });
	await find();
	expectSelected(tool, { paragraph: 7, start: 0, end: shared.length });
});

test("press.find.none", async () => {
	const { values, report, tool } = await openReport("press.find.none");
	const west = report.paragraph(9).text;
	await selectWord(tool, report.word(3, values.int(2, 8)), 3);
	expect(await tool.run("edit.search", { text: west.toLowerCase() })).toBe(1);
	expectSelected(tool, { paragraph: 9, start: 0, end: west.length });
	expect(await tool.run("edit.search", { text: "zebra" })).toBe(0);
	expect(await problemAfter(tool, () => tool.run("edit.find", { findWhat: "zebra" }))).toBe(
		NOT_FOUND,
	);
	expectSelected(tool, { paragraph: 9, start: 0, end: west.length });
});

test("press.find.replace", async () => {
	const values = random("press.find.replace");
	const { shared, file } = makeShared(values);
	const east = word(values, [shared]);
	const findWhat = shared.toLowerCase();
	const tool = await openFile(file);
	const table = tableTexts(tableAt(tool, 1));
	await place(tool, 1);
	await tool.run("edit.find", { findWhat });
	await tool.run("edit.replace", { findWhat, replaceWith: east });
	expect(textAt(tool, 7)).toBe(east);
	expectSelected(tool, { in: NORTH, paragraph: 1, start: 0, end: shared.length });
	await tool.run("edit.find-again");
	expectSelected(tool, { in: NORTH, paragraph: 1, start: 0, end: shared.length });
	expect(tableTexts(tableAt(tool, 1))).toEqual(table);
});

test("press.find.replace-all", async () => {
	const { file, results, rest, outcomes } = makeResults("press.find.replace-all");
	const tool = await openFile(file);
	const before = textsIn(tool);
	const args = { findWhat: results.toLowerCase(), replaceWith: outcomes.toLowerCase() };
	await place(tool, 1);
	expect(await tool.run("edit.replace-all", args)).toBe(2);
	expect(textAt(tool, 5)).toBe(`${outcomes} ${rest}`);
	expect(textAt(tool, 6)).toBe(outcomes);
	expect(stylesIn(tool)[5]).toBe("Heading 1");
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual(before);
});

test("press.find.selection", async () => {
	const { file, results, rest, outcomes } = makeResults("press.find.selection");
	const tool = await openFile(file);
	const before = textsIn(tool);
	const args = { findWhat: results, replaceWith: outcomes };
	await select(tool, { paragraph: 5, start: 0, end: textAt(tool, 5).length });
	await expect(tool.run("edit.replace-all", args)).rejects.toThrow(
		"Do you want to search the rest of the document?",
	);
	expect(textsIn(tool)).toEqual(before);
	expect(await tool.run("edit.replace-all", { ...args, rest: false })).toBe(1);
	expect(textAt(tool, 5)).toBe(`${outcomes} ${rest}`);
	expect(textAt(tool, 6)).toBe(results);
});
