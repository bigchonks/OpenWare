import type { Locator, Page } from "@playwright/test";
import { expect, test } from "@suite/e2e";
import { chooseFile, openFeature, savedPdf } from "./support.ts";

const REGION = "Document properties";

function field(panel: Locator, name: string): Locator {
	return panel.getByRole("textbox", { name, exact: true });
}

async function openAlpha(page: Page): Promise<Locator> {
	const panel = await openFeature(page, REGION);
	await chooseFile(page, panel, "Choose PDF for properties", "alpha.pdf");
	return panel;
}

test("pdf.metadata.view", async ({ page }) => {
	const panel = await openAlpha(page);
	await expect(field(panel, "Title")).toHaveValue("Alpha");
	await expect(field(panel, "Author")).toHaveValue("Suite Fixtures");
	await expect(panel).toContainText(/\b3 pages\b/);
});

test("pdf.metadata.edit", async ({ page }) => {
	const panel = await openAlpha(page);
	await expect(field(panel, "Title")).toHaveValue("Alpha");
	await field(panel, "Title").fill("Quarterly report");
	const saved = await savedPdf(page, panel, "Save properties");
	expect(saved.title).toBe("Quarterly report");
	expect(saved.pages).toHaveLength(3);
});
