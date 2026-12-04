import { expect, fixtureFile, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import { addFromMenu, openToolkit, pages, savePdf, type Tool, texts } from "./support.ts";

/** Adds notes.txt and checks the saved PDF holds its text on one page. */
async function addNotes(page: Page, tool: Tool): Promise<void> {
	await addFromMenu(page, tool, "Add text file", ["notes.txt"]);
	const saved = texts(await savePdf(page, tool));
	const notes = fixtureFile("pdf-toolkit", "notes.txt").buffer.toString("utf8");
	expect(saved).toHaveLength(1);
	expect(saved[0]).toContain(notes.replace(/\s+/g, " ").trim());
}

test("pdf.text.convert", async ({ page }) => {
	await addNotes(page, await openToolkit(page));
});

test("pdf.text.invalid", async ({ page }) => {
	const tool = await openToolkit(page);
	await addFromMenu(page, tool, "Add text file", ["photo.png"]);
	await expect(tool.getByRole("alert")).toContainText("photo.png");
	await expect(pages(tool).getByRole("option")).toHaveCount(0);
	await addNotes(page, tool);
});
