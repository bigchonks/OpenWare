import { expect, test } from "vitest";
import {
	blocksIn,
	descendants,
	expectCursor,
	makeDocument,
	makeLine,
	openFile,
	paragraphAt,
	place,
	placeAtEnd,
	random,
	runsBetween,
	saveDocx,
	select,
	stylesIn,
	tableAt,
	tableTexts,
	textAt,
	textsIn,
	word,
} from "./support.ts";

/** Run properties that say nothing about how text looks. */
const SILENT = ["w:lang", "w:noProof"];

test("press.text.type", async () => {
	const values = random("press.text.type");
	const line = makeLine(values);
	const chosen = line.word(1, values.int(2, 5));
	const typed = word(values).toLowerCase();
	const before = line.paragraph(1).text;
	const end = chosen.start + typed.length;
	const expected = `${before.slice(0, chosen.start)}${typed}\v\t${before.slice(chosen.end)}`;
	const tool = await openFile(line.file);
	const { font, size, colour } = paragraphAt(tool, 1).runs[0] ?? {};
	await select(tool, { paragraph: 1, start: chosen.start, end: chosen.end });
	for (const text of [typed, "\v", "\t"]) await tool.run("text.type", { text });
	expect(textsIn(tool)).toEqual([expected]);
	expectCursor(tool, 1, end + 2);
	const plain = { font, size, colour, bold: false, italic: false, underline: "none", style: null };
	for (const run of runsBetween(paragraphAt(tool, 1), chosen.start, end)) {
		expect(run).toMatchObject(plain);
	}
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual([expected]);
	const written = paragraphAt(docx, 1);
	const own = runsBetween(written, chosen.start, end).flatMap((run) => run.own);
	expect(own.filter((name) => !SILENT.includes(name))).toEqual([]);
	for (const name of ["w:br", "w:tab"]) {
		const inRuns = descendants(written.xml, "w:r").flatMap((run) => descendants(run, name));
		expect(inRuns, name).toHaveLength(1);
	}
});

test("press.text.split", async () => {
	const values = random("press.text.split");
	const line = makeLine(values);
	const at = line.word(1, values.int(2, 6)).start;
	const { text } = line.paragraph(1);
	const expected = [text.slice(0, at), text.slice(at)];
	const tool = await openFile(line.file);
	await place(tool, 1, at);
	await tool.run("text.type", { text: "\n" });
	expect(textsIn(tool)).toEqual(expected);
	expect(stylesIn(tool)).toEqual(["Normal", "Normal"]);
	expectCursor(tool, 2, 0);
	const docx = await saveDocx(tool);
	expect(textsIn(docx)).toEqual(expected);
	expect(descendants(docx.document, "w:p")).toHaveLength(2);
});

test("press.text.new-paragraph", async () => {
	const values = random("press.text.new-paragraph");
	const report = makeDocument(values);
	const typed = word(values);
	const heading = report.paragraph(4).text;
	const at = values.int(2, heading.length - 2);
	const tool = await openFile(report.file);
	await placeAtEnd(tool, 2);
	await tool.run("text.type", { text: "\n" });
	await tool.run("text.type", { text: typed });
	expect(textAt(tool, 3)).toBe(typed);
	expect(stylesIn(tool).slice(1, 3)).toEqual(["Heading 1", "Normal"]);
	await place(tool, 5, at);
	await tool.run("text.type", { text: "\n" });
	expect(textsIn(tool)).toHaveLength(13);
	expect(textsIn(tool).slice(4, 6)).toEqual([heading.slice(0, at), heading.slice(at)]);
	expect(stylesIn(tool).slice(4, 6)).toEqual(["Heading 2", "Heading 2"]);
});

test("press.text.delete", async () => {
	const values = random("press.text.delete");
	const line = makeLine(values);
	// The cursor stands before word `at`; the words before and after it go, then a letter and a space.
	const at = values.int(3, 5);
	const { text } = line.paragraph(1);
	const start = (position: number) => line.word(1, position).start;
	const head = text.slice(0, start(at - 1));
	const rest = text.slice(start(at + 1));
	const steps: [string | undefined, string][] = [
		["word-before", head + text.slice(start(at))],
		["word-after", head + rest],
		[undefined, head + rest.slice(1)],
		["character-before", head.slice(0, -1) + rest.slice(1)],
	];
	const tool = await openFile(line.file);
	await place(tool, 1, start(at));
	for (const [what, expected] of steps) {
		await tool.run("text.delete", what === undefined ? {} : { what });
		expect(textsIn(tool), what ?? "Delete").toEqual([expected]);
	}
	expectCursor(tool, 1, head.length - 1);
});

test("press.text.join", async () => {
	const report = makeDocument(random("press.text.join"));
	const text = (number: number) => report.paragraph(number).text;
	const tool = await openFile(report.file);
	await place(tool, 3);
	await tool.run("text.delete", { what: "character-before" });
	await placeAtEnd(tool, 3);
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([
		text(1),
		text(2) + text(3),
		text(4) + text(5),
		...[6, 7, 8, 9, 10, 11].map(text),
	]);
	expect(stylesIn(tool).slice(1, 3)).toEqual(["Heading 1", "Heading 2"]);
});

test("press.text.edges", async () => {
	const report = makeDocument(random("press.text.edges"));
	const texts = report.paragraphs.map((paragraph) => paragraph.text);
	const tool = await openFile(report.file);
	const before = blocksIn(tool);
	for (const paragraph of [1, 11]) {
		await place(tool, paragraph);
		await tool.run("text.delete", { what: "character-before" });
		expect(blocksIn(tool), `Backspace at the start of paragraph ${paragraph}`).toEqual(before);
	}
	await select(tool, { paragraph: 7, start: 0, to: 10, end: 0 });
	await tool.run("text.delete");
	expect(textsIn(tool)).toEqual([...texts.slice(0, 6), ...texts.slice(9)]);
	expect(paragraphAt(tool, 7)).toMatchObject({ style: "Normal", list: null });
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
});
