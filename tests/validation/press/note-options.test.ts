import { expect, test } from "vitest";
import {
	descendants,
	dialogSettings,
	expectSettings,
	find,
	makeChapters,
	makeLine,
	openFile,
	type Press,
	placeAtEnd,
	problemAfter,
	random,
	saveDocx,
	textAt,
	textIn,
	word,
} from "./support.ts";
import { marksAndTexts, numberText, savedNotes, withAdditions } from "./support-references.ts";

const marksOf = (tool: Press) => tool.state().footnotes.map((note) => note.mark);

test("press.note-options.format", async () => {
	const values = random("press.note-options.format");
	const book = makeChapters(values, 4);
	const [format, saved] = values.pick([
		["a, b, c, …", "lowerLetter"],
		["A, B, C, …", "upperLetter"],
		["I, II, III, …", "upperRoman"],
	] as const);
	const startAt = values.int(2, 20);
	const note = () => ({ end: [{ footnote: word(values) }] });
	const tool = await openFile(withAdditions(book, { 3: note(), 11: note(), 15: note() }));
	await tool.run("note.options", { notes: "Footnotes", location: "Below text", format, startAt });
	expect(marksOf(tool)).toEqual([0, 1, 2].map((index) => numberText(startAt + index, saved)));
	const section = (await saveDocx(tool)).sections.at(-1)?.xml;
	const written = ["w:pos", "w:numFmt", "w:numStart"].map(
		(name) => find(section, `w:footnotePr/${name}`)?.attributes["w:val"],
	);
	expect(written).toEqual(["beneathText", saved, String(startAt)]);
});

test("press.note-options.symbols", async () => {
	const values = random("press.note-options.symbols");
	const book = makeChapters(values, 4);
	const note = () => ({ end: [{ footnote: word(values) }] });
	const additions = { 3: note(), 4: note(), 7: note(), 11: note(), 15: note() };
	const tool = await openFile(withAdditions(book, additions));
	await tool.run("note.options", { notes: "Footnotes", format: "*, †, ‡, §, …" });
	expect(marksOf(tool)).toEqual(["*", "†", "‡", "§", "**"]);
	await tool.run("note.options", { notes: "Footnotes", numbering: "Restart each page" });
	expect(marksOf(tool)).toEqual(["*", "†", "*", "*", "*"]);
});

test("press.note-options.custom-mark", async () => {
	const values = random("press.note-options.custom-mark");
	const book = makeChapters(values, 4);
	const [one, other, typed] = [word(values), word(values), word(values)];
	const customMark = values.pick(["#", "@", "+", "¶"]);
	const tool = await openFile(
		withAdditions(book, { 3: { end: [{ footnote: one }] }, 11: { end: [{ footnote: other }] } }),
	);
	await placeAtEnd(tool, 7);
	await tool.run("note.options", { notes: "Footnotes", customMark, insert: true });
	await tool.run("text.type", { text: typed });
	expect(marksAndTexts(tool.state().footnotes)).toEqual([
		["1", one],
		[customMark, typed],
		["2", other],
	]);
	const saved = await saveDocx(tool);
	const follows = descendants(saved.document, "w:footnoteReference").map((reference) =>
		["1", "true", "on"].includes(reference.attributes["w:customMarkFollows"] ?? "0"),
	);
	expect(follows).toEqual([false, true, false]);
});

test("press.note-options.convert", async () => {
	const values = random("press.note-options.convert");
	const book = makeChapters(values, 4);
	const [alpha, beta, gamma] = [word(values), word(values), word(values)];
	const tool = await openFile(
		withAdditions(book, {
			3: { end: [{ footnote: alpha }] },
			11: { end: [{ footnote: beta }] },
			15: { end: [{ endnote: gamma }] },
		}),
	);
	await placeAtEnd(tool, 1, { footnote: 2 });
	await tool.run("note.convert-this");
	expect(marksAndTexts(tool.state().footnotes)).toEqual([["1", alpha]]);
	expect(marksAndTexts(tool.state().endnotes)).toEqual([
		["i", beta],
		["ii", gamma],
	]);
	await tool.run("note.convert", { what: "Swap footnotes and endnotes" });
	const { footnotes, endnotes } = tool.state();
	expect(marksAndTexts(footnotes)).toEqual([
		["1", beta],
		["2", gamma],
	]);
	expect(marksAndTexts(endnotes)).toEqual([["i", alpha]]);
	expect([...footnotes, ...endnotes].map((note) => note.at.paragraph)).toEqual([11, 15, 3]);
	for (const number of [3, 11, 15]) {
		expect(textAt(tool, number)).toBe(`${book.paragraph(number).text}\uFFFC`);
	}
});

test("press.note-options.separator", async () => {
	const values = random("press.note-options.separator");
	const line = makeLine(values);
	const text = word(values);
	const tool = await openFile(withAdditions(line, { 1: { end: [{ footnote: word(values) }] } }));
	const saved = async () => {
		const [note, ...more] = savedNotes(await saveDocx(tool), "footnote", "separator");
		expect(note).toBeDefined();
		expect(more).toEqual([]);
		return { text: textIn(note).trim(), lines: descendants(note, "w:separator").length };
	};
	await tool.run("note.separator", { notes: "footnotes", part: "separator", text });
	expect(await saved()).toEqual({ text, lines: 0 });
	await tool.run("note.separator", { notes: "footnotes", part: "separator", reset: true });
	expect(await saved()).toEqual({ text: "", lines: 1 });
	const start = () => tool.run("note.options", { notes: "Footnotes", startAt: 0 });
	expect(await problemAfter(tool, start)).toBe("The number must be between 1 and 16383.");
});

test("press.note-options.settings", async () => {
	const values = random("press.note-options.settings");
	const notes = { end: [{ footnote: word(values) }, { endnote: word(values) }] };
	const tool = await openFile(withAdditions(makeChapters(values), { 3: notes }));
	await placeAtEnd(tool, 7);
	await expectSettings(tool, "press.note-options");
	expect(await dialogSettings(tool, "note.options")).toMatchObject({
		notes: "Footnotes",
		columns: "Match section layout",
		numbering: "Continuous",
		applyTo: "Whole document",
	});
});
