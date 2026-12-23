import { pdfSummary } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import {
	makeChapters,
	makeDocument,
	newDocument,
	openFile,
	random,
	readDocx,
	tableAt,
	tableTexts,
	textsIn,
	word,
} from "./support.ts";
import {
	chapterTitles,
	expectPages,
	expectSizes,
	PAPERS,
	saveQuestion,
	sendTo,
	stem,
} from "./support-files.ts";

// A headless session has no platform to ask which app takes the file, so each test names the app,
// as the spec's file.send-to allows.

test("press.send-to.docx", async () => {
	const values = random("press.send-to.docx");
	const report = makeDocument(values);
	const app = `${word(values).toLowerCase()}-viewer`;
	const tool = await openFile(report.file);
	const sent = await sendTo(tool, app, "docx");
	expect(sent).toMatchObject({ app, name: report.file.name, pages: 1 });
	const docx = readDocx(sent.bytes);
	expect(textsIn(docx)).toEqual(report.paragraphs.map((paragraph) => paragraph.text));
	expect(tableTexts(tableAt(docx, 1))).toEqual(report.table);
});

test("press.send-to.pdf", async () => {
	const values = random("press.send-to.pdf");
	const book = makeChapters(values, values.int(4, 6));
	const app = `${word(values).toLowerCase()}-toolkit`;
	const tool = await openFile(book.file);
	const sent = await sendTo(tool, app, "pdf");
	expect(sent).toMatchObject({ app, name: `${stem(book.file)}.pdf`, pages: book.count });
	const pdf = await pdfSummary(sent.bytes);
	expectPages(
		pdf,
		chapterTitles(book).map((title) => [title]),
	);
	expectSizes(pdf, PAPERS.A4);
});

test("press.send-to.unsaved", async () => {
	const values = random("press.send-to.unsaved");
	const typed = word(values);
	const app = `${word(values).toLowerCase()}-viewer`;
	const tool = await newDocument();
	await tool.run("text.type", { text: typed });
	const sent = await sendTo(tool, app, "docx");
	expect(sent).toMatchObject({ app, name: "Document1.docx" });
	expect(textsIn(readDocx(sent.bytes))).toEqual([typed]);
	await expect(tool.run("file.new")).rejects.toThrow(saveQuestion("Document1"));
	expect(textsIn(tool)).toEqual([typed]);
});
