import { expect, test } from "vitest";
import { linesOf, makeDocument, numbers, openDocument, random, savePdf, texts } from "./support.ts";

async function expectResized(id: string, size: string, expected: [number, number]): Promise<void> {
	const document = makeDocument(random(id));
	const tool = await openDocument(document);
	await tool.run("document.resize", { size });
	const saved = await savePdf(tool);
	const sizes = saved.pages.map((page) => [Math.round(page.width), Math.round(page.height)]);
	expect(sizes).toEqual(numbers(document.pages).map(() => expected));
	const lines = linesOf(document, ...numbers(document.pages));
	for (const [index, text] of texts(saved).entries()) expect(text).toContain(lines[index]);
}

test("pdf.resize.a4", async () => {
	await expectResized("pdf.resize.a4", "A4", [595, 842]);
});

test("pdf.resize.a5", async () => {
	await expectResized("pdf.resize.a5", "A5", [420, 595]);
});
