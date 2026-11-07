import { expect, test } from "@suite/e2e";
import { button, chooseFile, countDownloads, openFeature, savedPdf, texts } from "./support.ts";

const REGION = "Watermark";

test("pdf.watermark.text", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to watermark", "alpha.pdf");
	await panel.getByRole("textbox", { name: "Watermark text", exact: true }).fill("DRAFT");
	const pages = texts(await savedPdf(page, panel, "Watermark and save"));
	expect(pages).toHaveLength(3);
	for (const [index, text] of pages.entries()) {
		expect(text).toContain("DRAFT");
		expect(text).toContain(`Alpha page ${index + 1}`);
	}
});

test("pdf.watermark.empty", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF to watermark", "alpha.pdf");
	const downloads = countDownloads(page);
	await button(panel, "Watermark and save").click();
	await expect(panel.getByRole("alert")).toContainText(/text/i);
	expect(downloads()).toBe(0);
	await panel.getByRole("textbox", { name: "Watermark text", exact: true }).fill("DRAFT");
	const pages = texts(await savedPdf(page, panel, "Watermark and save"));
	expect(pages).toHaveLength(3);
	expect(pages.filter((text) => !text.includes("DRAFT"))).toEqual([]);
});
