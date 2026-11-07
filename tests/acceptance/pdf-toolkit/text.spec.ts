import type { Locator, Page } from "@playwright/test";
import { expect, fixtureFile, test } from "@suite/e2e";
import {
	button,
	chooseFile,
	chooseFiles,
	countDownloads,
	openFeature,
	savedPdf,
	texts,
} from "./support.ts";

const REGION = "Text to PDF";

/** Converts notes.txt and checks the PDF holds its text on one page. */
async function convertNotes(page: Page, panel: Locator): Promise<void> {
	await chooseFile(page, panel, "Add text file", "notes.txt");
	const pages = texts(await savedPdf(page, panel, "Convert to PDF"));
	const notes = fixtureFile("pdf-toolkit", "notes.txt").buffer.toString("utf8");
	expect(pages).toHaveLength(1);
	expect(pages[0]).toContain(notes.replace(/\s+/g, " ").trim());
}

test("pdf.text.convert", async ({ page }) => {
	await convertNotes(page, await openFeature(page, REGION));
});

test("pdf.text.invalid", async ({ page }) => {
	const panel = await openFeature(page, REGION);
	const downloads = countDownloads(page);
	await chooseFiles(page, button(panel, "Add text file"), ["photo.png"]);
	await expect(panel.getByRole("alert")).toContainText("photo.png");
	expect(downloads()).toBe(0);
	await convertNotes(page, panel);
});
