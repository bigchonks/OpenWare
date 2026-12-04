import { expect, test } from "@openware/e2e";
import { alphaTiles, button, openPdf, pageTile, savePdf, selectPages } from "./support.ts";

test("pdf.rotate.selected", async ({ page }) => {
	const tool = await openPdf(page);
	await expect(button(tool, "Rotate left")).toBeDisabled();
	await expect(button(tool, "Rotate right")).toBeDisabled();
	await pageTile(tool, "alpha.pdf page 2").click();
	await button(tool, "Rotate right").click();
	const saved = await savePdf(page, tool);
	expect(saved.pages.map((pdfPage) => pdfPage.rotation)).toEqual([0, 90, 0]);
});

test("pdf.rotate.all", async ({ page }) => {
	const tool = await openPdf(page);
	await selectPages(tool, alphaTiles(1, 2, 3));
	await button(tool, "Rotate left").click();
	const saved = await savePdf(page, tool);
	expect(saved.pages.map((pdfPage) => pdfPage.rotation)).toEqual([270, 270, 270]);
});
