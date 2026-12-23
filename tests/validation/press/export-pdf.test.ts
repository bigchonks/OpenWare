import { expect, test } from "vitest";
import {
	dialogSettings,
	type InlineSpec,
	makeChapters,
	makeDocument,
	openFile,
	random,
	word,
	writeDocx,
} from "./support.ts";
import {
	chapterTitles,
	expectMarkup,
	expectPages,
	expectRanges,
	expectSelectionAlone,
	expectSizes,
	exportedPdf,
	PAPERS,
	pdfLinks,
	stem,
} from "./support-files.ts";

test("press.export-pdf.pages", async () => {
	const values = random("press.export-pdf.pages");
	const book = makeChapters(values, values.int(4, 6));
	const tool = await openFile(book.file);
	expect(await dialogSettings(tool, "save", { format: "pdf" })).toMatchObject({
		...{ range: "all", parity: "all", perSheet: 1, paper: "none" },
		...{ markup: true, properties: true, tags: true, bookmarks: false },
	});
	const { name, pdf } = await exportedPdf(tool);
	expect(name).toBe(`${stem(book.file)}.pdf`);
	expectPages(
		pdf,
		chapterTitles(book).map((title) => [title]),
	);
	expectSizes(pdf, PAPERS.A4);
	expect(tool.state().document.name).toBe(book.file.name);
});

test("press.export-pdf.range", async () => {
	await expectRanges(random("press.export-pdf.range"), exportedPdf);
});

test("press.export-pdf.selection", async () => {
	await expectSelectionAlone(random("press.export-pdf.selection"), exportedPdf);
});

test("press.export-pdf.sheets", async () => {
	const values = random("press.export-pdf.sheets");
	const book = makeChapters(values, values.int(4, 6));
	const titles = chapterTitles(book);
	const paper = values.pick(["Letter", "Legal", "A3", "A5"] as const);
	const tool = await openFile(book.file);
	const odd = await exportedPdf(tool, { parity: "odd" });
	const kept = titles.filter((_, index) => index % 2 === 0);
	expectPages(
		odd.pdf,
		kept.map((title) => [title]),
	);
	const two = await exportedPdf(tool, { perSheet: 2 });
	expectPages(
		two.pdf,
		kept.map((title, index) => [title, titles[2 * index + 1] ?? ""]),
	);
	expectSizes(two.pdf, [841.9, 595.3]);
	const scaled = await exportedPdf(tool, { paper });
	expect(scaled.pdf.pages).toHaveLength(book.count);
	expectSizes(scaled.pdf, PAPERS[paper]);
});

test("press.export-pdf.markup", async () => {
	await expectMarkup(random("press.export-pdf.markup"), exportedPdf);
});

test("press.export-pdf.links", async () => {
	const values = random("press.export-pdf.links");
	const report = makeDocument(values);
	const link = `https://openware.app/${word(values).toLowerCase()}`;
	const { text } = report.paragraph(3);
	const linked = report.word(3, values.int(2, 8));
	const inlines: InlineSpec[] = [
		text.slice(0, linked.start),
		{ text: linked.text, link },
		text.slice(linked.end),
	];
	const blocks = report.spec.blocks.map((block) => (block === text ? { text: inlines } : block));
	const tool = await openFile({ name: report.file.name, bytes: writeDocx({ blocks }) });
	const { bytes, pdf } = await exportedPdf(tool, { bookmarks: true });
	expect(pdf.pages).toHaveLength(1);
	expect(pdfLinks(bytes)).toContain(link);
	const outline = pdf.bookmarks.map(({ title, children }) => ({
		title,
		children: children.map((child) => child.title),
	}));
	expect(outline).toEqual([
		{ title: report.paragraph(2).text, children: [report.paragraph(4).text] },
		{ title: report.paragraph(6).text, children: [] },
	]);
});
