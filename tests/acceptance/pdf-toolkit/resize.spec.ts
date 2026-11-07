import type { Page } from "@playwright/test";
import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf, texts } from "./support.ts";

async function resized(page: Page, size: string): Promise<void> {
	const panel = await openFeature(page, "Resize pages");
	await chooseFile(page, panel, "Choose PDF to resize", "alpha.pdf");
	await panel
		.getByRole("combobox", { name: "Page size", exact: true })
		.selectOption({ label: size });
	const saved = await savedPdf(page, panel, "Resize and save");
	const sizes = saved.pages.map((sheet) => [Math.round(sheet.width), Math.round(sheet.height)]);
	const expected = size === "A4" ? [595, 842] : [420, 595];
	expect(sizes).toEqual([expected, expected, expected]);
	texts(saved).forEach((text, index) => {
		expect(text).toContain(`Alpha page ${index + 1}`);
	});
}

test("pdf.resize.a4", async ({ page }) => {
	await resized(page, "A4");
});

test("pdf.resize.a5", async ({ page }) => {
	await resized(page, "A5");
});
