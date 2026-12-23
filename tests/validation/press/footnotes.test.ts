import { expect, test } from "vitest";
import {
	descendants,
	expectCursor,
	makeChapters,
	makeLine,
	makeShapes,
	openFile,
	place,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	select,
	selectText,
	stylesIn,
	textAt,
	textsIn,
	word,
} from "./support.ts";
import { marksAndTexts, savedNotes, withAdditions } from "./support-references.ts";

const MARK = "\uFFFC";

test("press.footnotes.footnote", async () => {
	const values = random("press.footnotes.footnote");
	const line = makeLine(values);
	const at = line.word(1, values.int(2, 6)).start + values.int(1, 4);
	const note = `${word(values)} ${word(values).toLowerCase()}`;
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("note.insert-footnote");
	await tool.run("text.type", { text: note });
	expect(textsIn(tool)).toEqual([`${text.slice(0, at)}${MARK}${text.slice(at)}`]);
	expect(tool.state().footnotes).toHaveLength(1);
	expect(tool.state().footnotes[0]).toMatchObject({ mark: "1", text: note, page: 1 });
	const saved = await saveDocx(tool);
	expect(saved.footnotes.map((each) => each.text)).toEqual([note]);
	expect(savedNotes(saved, "footnote")).toHaveLength(1);
	expect(descendants(saved.document, "w:footnoteReference")).toHaveLength(1);
});

test("press.footnotes.endnote", async () => {
	const values = random("press.footnotes.endnote");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 6));
	const note = `${word(values)} ${word(values).toLowerCase()}`;
	const { text } = line.paragraph(1);
	const tool = await openFile(line.file);
	await selectText(tool, 1, chosen.text);
	await tool.run("note.insert-endnote");
	await tool.run("text.type", { text: note });
	expect(textAt(tool, 1)).toBe(`${text.slice(0, chosen.end)}${MARK}${text.slice(chosen.end)}`);
	expect(marksAndTexts(tool.state().endnotes)).toEqual([["i", note]]);
	expect(tool.state().endnotes[0]?.at).toMatchObject({ paragraph: 1, offset: chosen.end });
	const saved = await saveDocx(tool);
	expect(saved.endnotes.map((each) => each.text)).toEqual([note]);
	expect(savedNotes(saved, "endnote")).toHaveLength(1);
	expect(descendants(saved.document, "w:endnoteReference")).toHaveLength(1);
});

test("press.footnotes.renumber", async () => {
	const values = random("press.footnotes.renumber");
	const book = makeChapters(values, values.int(4, 6));
	const [first, alpha, beta] = [word(values), word(values), word(values)];
	const third = values.int(3, book.count);
	const second = values.int(2, third - 1);
	const [middle, last] = [4 * second - 1, 4 * third - 1];
	const tool = await openFile(
		withAdditions(book, {
			[middle]: { end: [{ footnote: alpha }] },
			[last]: { end: [{ footnote: beta }] },
		}),
	);
	await placeAtEnd(tool, 3);
	await tool.run("note.insert-footnote");
	await tool.run("text.type", { text: first });
	expect(tool.state().footnotes).toMatchObject([
		{ mark: "1", text: first, page: 1 },
		{ mark: "2", text: alpha, page: second },
		{ mark: "3", text: beta, page: third },
	]);
	await placeAtEnd(tool, middle);
	await tool.run("text.delete", { what: "character-before" });
	expect(textAt(tool, middle)).toBe(book.paragraph(middle).text);
	expect(marksAndTexts(tool.state().footnotes)).toEqual([
		["1", first],
		["2", beta],
	]);
});

test("press.footnotes.text", async () => {
	const values = random("press.footnotes.text");
	const line = makeLine(values);
	const [note, second] = [`${word(values)} ${word(values).toLowerCase()}`, word(values)];
	const tool = await openFile(withAdditions(line, { 1: { end: [{ footnote: note }] } }));
	const where = { footnote: 1 };
	await placeAtEnd(tool, 1, where);
	await tool.run("text.type", { text: `\n${second}` });
	expect(tool.state().footnotes.map((each) => each.text)).toEqual([`${note}\n${second}`]);
	expect(stylesIn(tool, where)).toEqual(["Footnote Text", "Footnote Text"]);
	expect(textAt(tool, 2, where)).toBe(second);
	const start = textAt(tool, 1, where).indexOf(note);
	await select(tool, { in: where, paragraph: 1, start, to: 2, end: second.length });
	await tool.run("text.delete");
	expect(textAt(tool, 1)).toBe(`${line.paragraph(1).text}${MARK}`);
	expect(marksAndTexts(tool.state().footnotes)).toEqual([["1", ""]]);
});

test("press.footnotes.move", async () => {
	const values = random("press.footnotes.move");
	const book = makeChapters(values, values.int(4, 6));
	const last = 4 * values.int(3, book.count) - 1;
	const [first, second] = [3, 4 * values.int(2, (last + 1) / 4 - 1) - 1];
	const tool = await openFile(
		withAdditions(book, {
			[first]: { end: [{ footnote: word(values) }] },
			[second]: { end: [{ footnote: word(values) }] },
			[last]: { end: [{ endnote: word(values) }] },
		}),
	);
	const endOf = (number: number) => book.paragraph(number).text.length;
	await place(tool, 1);
	for (const expected of [first, second, second]) {
		await tool.run("note.next-footnote");
		expectCursor(tool, expected, endOf(expected));
	}
	await tool.run("note.next-endnote");
	expectCursor(tool, last, endOf(last));
	await tool.run("note.show", { area: "endnotes" });
	const { cursor } = tool.state().selection;
	expect(cursor).toMatchObject({ in: { endnote: 1 }, paragraph: 1 });
	// Before the note's own mark, or after it and its space.
	expect(cursor?.offset).toBeLessThanOrEqual(2);
	await tool.run("note.show");
	expectCursor(tool, last, endOf(last));
});

test("press.footnotes.disabled", async () => {
	const values = random("press.footnotes.disabled");
	const line = makeLine(values);
	const drawing = makeShapes(values);
	const tool = await openFile(withAdditions(line, { 1: { end: [{ footnote: word(values) }] } }));
	await placeAtEnd(tool, 1, { footnote: 1 });
	expect(tool.state().disabled).toContain("note.insert-endnote");
	expect(await problemAfter(tool, () => tool.run("note.insert-footnote"))).toBe(
		"This is not a valid action for footnotes.",
	);
	await tool.run("note.insert-endnote").catch(() => undefined);
	expect(tool.state().footnotes).toHaveLength(1);
	expect(tool.state().endnotes).toEqual([]);
	await tool.open([drawing.file]);
	await placeAtEnd(tool, 1, { object: "Text Box 3" });
	for (const command of ["note.insert-footnote", "note.insert-endnote"]) {
		expect(tool.state().disabled).toContain(command);
		await tool.run(command).catch(() => undefined);
	}
	expect(tool.state().footnotes).toEqual([]);
	expect(tool.state().endnotes).toEqual([]);
});
