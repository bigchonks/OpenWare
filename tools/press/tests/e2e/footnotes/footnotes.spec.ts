import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const note = (tool: FrameLocator, name: string) =>
	pages(tool).getByRole("group", { name, exact: true });

/** Chooses an item of References > Footnotes. */
async function choose(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "References", exact: true }).click();
	await item(tool, "Footnotes").click();
	await item(tool, name).click();
}

/** Types a word with a footnote and an endnote after it, and leaves the cursor in the endnote. */
async function typeNotes(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Quick");
	await page.keyboard.press("ControlOrMeta+Alt+f");
	await page.keyboard.type("Seen in May");
	await choose(tool, "Show Notes");
	await page.keyboard.press("End");
	await page.keyboard.press("ControlOrMeta+Alt+d");
	await page.keyboard.type("Source unknown");
}

test("adds a footnote and an endnote with the keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeNotes(page, tool);
	await expect(note(tool, "Footnote 1")).toContainText("Seen in May");
	await expect(note(tool, "Endnote i")).toContainText("Source unknown");
	await expect(pages(tool).getByTitle("Seen in May")).toHaveCount(1);
	await expectAccessible(page);
});

test("asks which notes to show and goes back to the mark", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeNotes(page, tool);
	await choose(tool, "Previous Footnote");
	await choose(tool, "Show Notes");
	const dialog = tool.getByRole("dialog", { name: "Show Notes" });
	await expectAccessible(page);
	await dialog.getByRole("radio", { name: "View endnote area" }).check();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await page.keyboard.type("Its ");
	await expect(note(tool, "Endnote i")).toContainText("Its Source unknown");
});

test("goes to a note and back with a double-click on its mark", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeNotes(page, tool);
	await pages(tool).getByTitle("Seen in May").dblclick();
	await page.keyboard.type("First ");
	await expect(note(tool, "Footnote 1")).toContainText("First Seen in May");

	await note(tool, "Footnote 1").getByText("First Seen in May").click({ button: "right" });
	await item(tool, "Go to Footnote").click();
	await page.keyboard.type("er");
	await expect(pages(tool).getByText("Quicker")).toBeVisible();
});
