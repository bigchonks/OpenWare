import { expect, test } from "@openware/e2e";
import { choose, openPdf, savePdf, texts } from "./support.ts";

test("pdf.page-numbers.add", async ({ page }) => {
	const tool = await openPdf(page);
	await choose(tool, "Document", "Add page numbers");
	const pages = texts(await savePdf(page, tool));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) expect(text).toContain(`Page ${index + 1} of 3`);
});
