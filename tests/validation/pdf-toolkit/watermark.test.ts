import { expect, test } from "vitest";
import {
	linesOf,
	makeDocument,
	numbers,
	openDocument,
	problemAfter,
	random,
	savePdf,
	texts,
	word,
} from "./support.ts";

test("pdf.watermark.text", async () => {
	const values = random("pdf.watermark.text");
	const document = makeDocument(values);
	const mark = word(values, [document.word]).toUpperCase();
	const tool = await openDocument(document);
	await tool.run("document.watermark", { text: mark });
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(document.pages);
	const lines = linesOf(document, ...numbers(document.pages));
	for (const [index, text] of pages.entries()) {
		expect(text).toContain(mark);
		expect(text).toContain(lines[index]);
	}
});

test("pdf.watermark.empty", async () => {
	const values = random("pdf.watermark.empty");
	const document = makeDocument(values);
	const mark = word(values, [document.word]).toUpperCase();
	const tool = await openDocument(document);
	const problem = await problemAfter(tool, () => tool.run("document.watermark", { text: "" }));
	expect(problem).toMatch(/text/i);
	await tool.run("document.watermark", { text: mark });
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(document.pages);
	expect(pages.filter((text) => !text.includes(mark))).toEqual([]);
});
