import { expect, test } from "vitest";
import { openPdf, savePdf, texts } from "./support.ts";

test("pdf.page-numbers.add", async () => {
	const tool = await openPdf();
	await tool.run("document.page-numbers");
	const pages = texts(await savePdf(tool));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) expect(text).toContain(`Page ${index + 1} of 3`);
});
