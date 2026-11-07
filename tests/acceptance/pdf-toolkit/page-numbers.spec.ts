import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, texts } from "./support.ts";

test("pdf.page-numbers.add", async ({ page }) => {
	const panel = await openFeature(page, "Page numbers");
	await chooseFile(page, panel, "Choose PDF to number", "alpha.pdf");
	const pages = texts(await savedPdf(page, panel, "Number pages and save"));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) expect(text).toContain(`Page ${index + 1} of 3`);
});
