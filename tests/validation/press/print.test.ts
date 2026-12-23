import { expect, test } from "vitest";
import {
	dialogSettings,
	expectSettings,
	makeChapters,
	makeLine,
	openFile,
	random,
	word,
} from "./support.ts";
import {
	chapterTitles,
	expectMarkup,
	expectPages,
	expectRanges,
	expectSelectionAlone,
	expectSizes,
	PAPERS,
	printed,
	saveQuestion,
	stem,
	typeAtStart,
} from "./support-files.ts";

test("press.print.all", async () => {
	const values = random("press.print.all");
	const book = makeChapters(values, values.int(4, 6));
	const typed = word(values);
	const tool = await openFile(book.file);
	await typeAtStart(tool, 3, `${typed} `);
	const { name, pdf } = await printed(tool);
	expect(name).toBe(`${stem(book.file)}.pdf`);
	const [first = "", ...others] = chapterTitles(book);
	expectPages(pdf, [[first, typed], ...others.map((title) => [title])]);
	expectSizes(pdf, PAPERS.A4);
	await expect(tool.run("file.new")).rejects.toThrow(saveQuestion(book.file.name));
});

test("press.print.range", async () => {
	await expectRanges(random("press.print.range"), printed);
});

test("press.print.selection", async () => {
	await expectSelectionAlone(random("press.print.selection"), printed);
});

test("press.print.sheets", async () => {
	const values = random("press.print.sheets");
	const book = makeChapters(values, values.int(4, 6));
	const titles = chapterTitles(book);
	const paper = values.pick(["Letter", "Legal", "A3", "A5"] as const);
	const tool = await openFile(book.file);
	const even = await printed(tool, { parity: "even" });
	expectPages(
		even.pdf,
		titles.filter((_, index) => index % 2 === 1).map((title) => [title]),
	);
	const two = await printed(tool, { perSheet: 2 });
	expect(two.pdf.pages).toHaveLength(Math.ceil(book.count / 2));
	expectPages({ ...two.pdf, pages: two.pdf.pages.slice(0, 1) }, [titles.slice(0, 2)]);
	expectSizes(two.pdf, [841.9, 595.3]);
	const scaled = await printed(tool, { paper });
	expect(scaled.pdf.pages).toHaveLength(book.count);
	expectSizes(scaled.pdf, PAPERS[paper]);
});

test("press.print.markup", async () => {
	await expectMarkup(random("press.print.markup"), printed);
});

test("press.print.settings", async () => {
	const tool = await openFile(makeLine(random("press.print.settings")).file);
	await expectSettings(tool, "press.print");
	expect(await dialogSettings(tool, "file.print")).toMatchObject({
		...{ range: "all", parity: "all", paper: "none", markup: true },
	});
});
