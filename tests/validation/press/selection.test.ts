import { expect, test } from "vitest";
import {
	expectCursor,
	expectSelected,
	makeChapters,
	makeDocument,
	makeLine,
	makeShapes,
	openFile,
	place,
	problemAfter,
	random,
	select,
	selectObjects,
	selectText,
	textAt,
	word,
} from "./support.ts";

test("press.selection.place", async () => {
	const values = random("press.selection.place");
	const report = makeDocument(values);
	const cell = { table: 1, row: values.int(1, 3), column: values.int(1, 3) };
	const tool = await openFile(report.file);
	await place(tool, 11);
	expectCursor(tool, 11, 0);
	expect(textAt(tool, 11)).toBe(report.paragraph(11).text);
	await place(tool, 1, 0, cell);
	expectCursor(tool, 1, 0, cell);
	expect(textAt(tool, 1, cell)).toBe(report.table[cell.row - 1]?.[cell.column - 1]);
});

test("press.selection.text", async () => {
	const values = random("press.selection.text");
	const report = makeDocument(values);
	const [first, last] = [report.word(3, values.int(2, 4)), report.word(5, values.int(1, 3))];
	const [third, fourth, fifth] = [3, 4, 5].map((number) => report.paragraph(number).text);
	const tool = await openFile(report.file);
	await select(tool, { paragraph: 3, start: first.start, to: 5, end: last.end });
	expectSelected(tool, { paragraph: 3, start: first.start, to: 5, end: last.end });
	expect(tool.state().selection.text).toBe(
		`${third?.slice(first.start)}\n${fourth}\n${fifth?.slice(0, last.end)}`,
	);
	await tool.run("select.unit", { paragraph: 3, offset: first.start + 2 });
	expectSelected(tool, { paragraph: 3, start: first.start, end: first.end + 1 });
	expect(tool.state().selection.text).toBe(`${first.text} `);
	await tool.run("select.unit", { unit: "paragraph", paragraph: 3, offset: first.start });
	expectSelected(tool, { paragraph: 3, start: 0, to: 4, end: 0 });
	// The paragraph before the table and the last one end after their last character, without a mark.
	for (const number of [10, 11]) {
		await tool.run("select.unit", { unit: "paragraph", paragraph: number, offset: 1 });
		const end = report.paragraph(number).text.length;
		expectSelected(tool, { paragraph: number, start: 0, end });
	}
});

test("press.selection.problems", async () => {
	const values = random("press.selection.problems");
	const report = makeDocument(values);
	const chosen = report.word(3, values.int(1, 9));
	const tool = await openFile(report.file);
	await selectText(tool, 3, chosen.text);
	const missing = values.int(12, 40);
	const cases: [string, () => Promise<void>][] = [
		[`There is no paragraph ${missing}.`, () => place(tool, missing)],
		[
			`Paragraph 10 holds only ${report.paragraph(10).text.length} characters.`,
			() => place(tool, 10, 99),
		],
		["There is no table 2.", () => place(tool, 1, 0, { table: 2, row: 1, column: 1 })],
	];
	for (const [problem, action] of cases) {
		expect(await problemAfter(tool, action)).toBe(problem);
		expectSelected(tool, { paragraph: 3, start: chosen.start, end: chosen.end });
	}
});

test("press.selection.keys", async () => {
	const values = random("press.selection.keys");
	const line = makeLine(values);
	const at = values.int(1, 4);
	const [from, next, after] = [at, at + 1, at + 2].map((position) => line.word(1, position).start);
	const end = line.paragraph(1).text.length;
	const tool = await openFile(line.file);
	await place(tool, 1, from);
	await tool.run("text.move", { to: "word-right" });
	expectCursor(tool, 1, next ?? 0);
	await tool.run("text.move", { to: "word-right", extend: true });
	expectSelected(tool, { paragraph: 1, start: next ?? 0, end: after ?? 0 });
	await tool.run("text.move", { to: "character-left" });
	expectCursor(tool, 1, next ?? 0);
	await tool.run("text.move", { to: "line-end", extend: true });
	expectSelected(tool, { paragraph: 1, start: next ?? 0, end });
	await tool.run("text.move", { to: "paragraph-up" });
	expectCursor(tool, 1, 0);
});

test("press.selection.pages", async () => {
	const values = random("press.selection.pages");
	const book = makeChapters(values, values.int(4, 6));
	const last = 4 * book.count;
	const end = book.paragraph(last).text.length;
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("text.move", { to: "page-down" });
	expect(tool.state().selection.page).toBe(2);
	await tool.run("text.move", { to: "window-bottom" });
	expect(tool.state().selection.cursor).toMatchObject({ in: null, paragraph: 8 });
	await tool.run("text.move", { to: "window-top" });
	expect(tool.state().selection.cursor).toMatchObject({ in: null, paragraph: 5 });
	await tool.run("text.move", { to: "document-end" });
	expectCursor(tool, last, end);
	expect(tool.state().status).toBe(`Page ${book.count} of ${book.count}`);
	await tool.run("text.move", { to: "document-start", extend: true });
	expectSelected(tool, { paragraph: 1, start: 0, to: last, end });
});

test("press.selection.objects", async () => {
	const values = random("press.selection.objects");
	const drawing = makeShapes(values);
	const names = drawing.objects.map((object) => object.name);
	const [one = "", other = ""] = values.shuffle(names);
	const missing = word(values);
	const tool = await openFile(drawing.file);
	await selectObjects(tool, one);
	expect(tool.state().selection.objects).toEqual([one]);
	await tool.run("object.select", { objects: [other], mode: "toggle" });
	const both = names.filter((name) => name === one || name === other);
	expect(tool.state().selection.objects).toEqual(both);
	expect(await problemAfter(tool, () => selectObjects(tool, missing))).toBe(
		`There is no object named ${missing}.`,
	);
	expect(tool.state().selection.objects).toEqual(both);
	await tool.run("select.none");
	expect(tool.state().selection.objects).toEqual([]);
	await tool.run("select.all");
	expectSelected(tool, { paragraph: 1, start: 0, end: drawing.paragraph(1).text.length });
});
