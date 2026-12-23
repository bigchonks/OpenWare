import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	blocksIn,
	fixture,
	makeChapters,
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
	stylesIn,
	tableAt,
	tableCount,
	tableTexts,
	textAt,
	textsIn,
	writeDocx,
} from "./support.ts";
import { Cast } from "./support-sources.ts";

const insert = (tool: Press, files: readonly HeadlessFile[], range?: string) =>
	tool.run("insert.text-from-file", { files, ...(range === undefined ? {} : { range }) });

const encoded = (name: string, text: string): HeadlessFile => ({
	name,
	bytes: new TextEncoder().encode(text),
});

/** Two lines of text without a line end after the second, as notes.txt has them. */
function notes(cast: Cast) {
	const lines = [0, 1].map(() => `${cast.next()} ${cast.next().toLowerCase()}`);
	return { lines, file: encoded("lines.txt", lines.join("\n")) };
}

test("press.text-from-file.document", async () => {
	const values = random("press.text-from-file.document");
	const [line, report] = [makeLine(values), makeDocument(values)];
	const first = line.paragraph(1);
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await insert(tool, [report.file]);
	const expected = [first, ...report.paragraphs];
	expect(textsIn(tool)).toEqual(expected.map((paragraph) => paragraph.text));
	expect(stylesIn(tool)).toEqual(expected.map((paragraph) => paragraph.style));
	const bulleted = paragraphsIn(tool).flatMap(({ list }, index) =>
		list?.label === "•" ? [index + 1] : [],
	);
	expect(bulleted).toEqual(report.list.map((number) => number + 1));
	expect(tableCount(tool)).toBe(1);
	expect(blocksIn(tool)[11]?.kind).toBe("table");
	expect(tableTexts(tableAt(tool, 1))).toEqual(report.table);
	await tool.run("edit.undo");
	expect(textsIn(tool)).toEqual([first.text]);
	expect(tableCount(tool)).toBe(0);
});

test("press.text-from-file.several", async () => {
	const values = random("press.text-from-file.several");
	const line = makeLine(values);
	const cast = new Cast(values, line);
	const text = line.paragraph(1).text;
	const { start } = line.word(1, values.int(2, 6));
	const { lines, file } = notes(cast);
	const [centred, bold] = [0, 1].map(() => `${cast.next()} ${cast.next().toLowerCase()}`);
	const letter = `{\\rtf1\\ansi\\ansicpg1252\\deff0{\\fonttbl{\\f0\\fswiss\\fcharset0 Inter;}}
\\pard\\qc\\f0\\fs24 ${centred}\\par
\\pard\\ql\\b\\fs28 ${bold}}
`;
	const tool = await openFile(line.file);
	await place(tool, 1, start);
	await insert(tool, [file, encoded("letter.rtf", letter)]);
	const parts = [text.slice(0, start), ...lines, centred, bold, text.slice(start)];
	expect(textsIn(tool)).toEqual(parts);
	expect(paragraphAt(tool, 4).align).toBe("centre");
	const formats = paragraphAt(tool, 5).runs.map((run) => [run.bold, run.size]);
	expect([...new Set(formats.map(String))]).toEqual(["true,14"]);
});

test("press.text-from-file.range", async () => {
	const values = random("press.text-from-file.range");
	const [line, other] = [makeLine(values), makeLine(values)];
	const cast = new Cast(values, line);
	const [name, missing] = [cast.next(), cast.next()];
	const { text, start, end } = other.word(1, values.int(1, 7));
	const whole = other.paragraph(1).text;
	const pieces = [whole.slice(0, start), { text, bookmark: name }, whole.slice(end)];
	const file = { name: other.file.name, bytes: writeDocx({ blocks: [{ text: pieces }] }) };
	const expected = [`${line.paragraph(1).text}${text}`];
	const tool = await openFile(line.file);
	await placeAtEnd(tool, 1);
	await insert(tool, [file], name);
	expect(textsIn(tool)).toEqual(expected);
	expect(await problemAfter(tool, () => insert(tool, [file], missing))).toBe(
		`There is no bookmark named ${missing}.`,
	);
	expect(textsIn(tool)).toEqual(expected);
});

test("press.text-from-file.style", async () => {
	const values = random("press.text-from-file.style");
	const report = makeDocument(values);
	const chapters = makeChapters(values, values.int(3, 5));
	const count = 4 * chapters.count;
	const size = values.int(26, 34);
	const tool = await openFile(report.file);
	await tool.run("style.modify", { style: "Heading 1", settings: { font: { size } } });
	await place(tool, 1);
	await insert(tool, [chapters.file]);
	const texts = chapters.paragraphs.map((paragraph) => paragraph.text);
	expect(textsIn(tool).slice(0, count)).toEqual(texts);
	const heading = paragraphAt(tool, 1);
	expect(heading.style).toBe("Heading 1");
	expect([...new Set(heading.runs.map((run) => run.size))]).toEqual([size]);
	expect(textAt(tool, count + 1)).toBe(report.paragraph(1).text);
});

test("press.text-from-file.invalid", async () => {
	const values = random("press.text-from-file.invalid");
	const line = makeLine(values);
	const { file } = notes(new Cast(values, line));
	const tool = await openFile(line.file);
	await place(tool, 1);
	expect(await problemAfter(tool, () => insert(tool, [file, fixture("broken.docx")]))).toBe(
		"Press cannot open broken.docx. It is not a document or is damaged.",
	);
	expect(textsIn(tool)).toEqual([line.paragraph(1).text]);
});
