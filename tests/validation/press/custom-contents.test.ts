import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeDocument,
	openFile,
	openFixture,
	place,
	placeAtEnd,
	random,
	saveDocx,
	selectText,
	stylesIn,
	textAt,
	textsIn,
} from "./support.ts";
import { codesOf, headingsOf, listedAfter, plainCode } from "./support-references.ts";

test("press.custom-contents.levels", async () => {
	const values = random("press.custom-contents.levels");
	const book = makeChapters(values, values.int(4, 6));
	const tool = await openFile(book.file);
	await placeAtEnd(tool, 4 * book.count);
	await tool.run("reference.custom-contents", { levels: 1, showPageNumbers: false });
	expect(listedAfter(tool, 4 * book.count)).toEqual(
		headingsOf(book, 1).map(({ text }) => ({ style: "TOC 1", text })),
	);
	expect(codesOf(await saveDocx(tool), "TOC")).toEqual(['TOC \\o "1-1" \\n \\h \\z \\u']);
});

test("press.custom-contents.plain-numbers", async () => {
	const values = random("press.custom-contents.plain-numbers");
	const book = makeChapters(values, values.int(4, 6));
	const tool = await openFile(book.file);
	await placeAtEnd(tool, 4 * book.count);
	const args = { levels: 2, rightAlign: false, hyperlinks: false };
	await tool.run("reference.custom-contents", args);
	expect(listedAfter(tool, 4 * book.count).map(({ text }) => text)).toEqual(
		headingsOf(book).map(({ text, chapter }) => `${text} ${chapter}`),
	);
	expect(tool.state().links).toEqual([]);
	expect(codesOf(tool, "TOC")).toEqual(['TOC \\o "1-2" \\p " " \\u']);
});

test("press.custom-contents.styles", async () => {
	const report = makeDocument(random("press.custom-contents.styles"));
	const tool = await openFile(report.file);
	await placeAtEnd(tool, 11);
	const styles = [{ style: "Title", level: 2 }];
	await tool.run("reference.custom-contents", { levels: 1, styles });
	expect(listedAfter(tool, 11)).toEqual([
		{ style: "TOC 2", text: `${report.paragraph(1).text}\t1` },
		{ style: "TOC 1", text: `${report.paragraph(2).text}\t1` },
		{ style: "TOC 1", text: `${report.paragraph(6).text}\t1` },
	]);
	expect(codesOf(tool, "TOC")).toEqual(['TOC \\o "1-1" \\h \\z \\t "Title,2" \\u']);
});

test("press.custom-contents.entry", async () => {
	const values = random("press.custom-contents.entry");
	const book = makeChapters(values, values.int(4, 6));
	const chapter = values.int(1, book.count);
	const from = book.paragraph(4 * chapter - 1);
	const tool = await openFile(book.file);
	await selectText(tool, from.number, book.shared);
	await tool.run("reference.mark-contents-entry", { level: 2 });
	expect(textAt(tool, from.number)).toBe(from.text);
	const [marked] = tool.state().fields;
	expect(plainCode(marked?.code ?? "")).toBe(`TC "${book.shared}" \\f C \\l "2"`);
	expect(marked?.paragraph).toBe(from.number);
	await placeAtEnd(tool, 4 * book.count);
	await tool.run("reference.custom-contents", { levels: 1, entryFields: true });
	const expected = headingsOf(book, 1).map((heading) => ({
		style: "TOC 1",
		text: `${heading.text}\t${heading.chapter}`,
	}));
	expected.splice(chapter, 0, { style: "TOC 2", text: `${book.shared}\t${chapter}` });
	expect(listedAfter(tool, 4 * book.count)).toEqual(expected);
});

test("press.custom-contents.replace", async () => {
	const values = random("press.custom-contents.replace");
	const book = makeChapters(values, values.int(4, 6));
	const tool = await openFile(book.file);
	await place(tool, 1);
	await tool.run("reference.contents", { design: "Automatic Table 1" });
	const before = textsIn(tool);
	await place(tool, 2, 1);
	await expect(tool.run("reference.custom-contents", { levels: 1 })).rejects.toThrow(
		"Do you want to replace the selected table of contents?",
	);
	expect(textsIn(tool)).toEqual(before);
	await place(tool, 2, 1);
	await tool.run("reference.custom-contents", { levels: 1, replace: true });
	const headings = headingsOf(book, 1);
	expect(codesOf(tool, "TOC")).toHaveLength(1);
	expect(textsIn(tool).slice(0, book.count + 1)).toEqual([
		...headings.map(({ text, chapter }) => `${text}\t${chapter + 1}`),
		book.paragraph(1).text,
	]);
	expect(stylesIn(tool)).not.toContain("TOC Heading");
});

test("press.custom-contents.settings", async () => {
	const tool = await openFixture("long.docx");
	await selectText(tool, 3, "harbour");
	await expectSettings(tool, "press.custom-contents");
	expect(await dialogSettings(tool, "reference.custom-contents")).toMatchObject({
		levels: 3,
		leader: ".......",
		formats: "From template",
	});
});
