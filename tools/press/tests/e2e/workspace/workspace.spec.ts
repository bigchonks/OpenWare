import { expect, type FilePayload, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function chooseFromFile(tool: FrameLocator, item: string): Promise<void> {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: item, exact: true }).click();
}

async function openFile(page: Page, tool: FrameLocator, file: FilePayload): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await chooseFromFile(tool, "Open");
	await (await chooser).setFiles(file);
}

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });

test("starts with an empty document that takes the typing at once", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(status(tool)).toHaveText("Page 1 of 1");
	await expect(tool.getByText("Document1", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Hello");
	await expect(pages(tool)).toContainText("Hello");
});

test("opens a document and shows its name, pages and text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, fixtureFile("press", "report.docx"));
	await expect(tool.getByText("report.docx", { exact: true })).toBeVisible();
	for (const text of ["Quarterly report", "Introduction", "North", "Thank you for reading."]) {
		await expect(pages(tool)).toContainText(text);
	}
	await expect(pages(tool)).toBeFocused();

	await openFile(page, tool, fixtureFile("press", "long.docx"));
	await expect(status(tool)).toHaveText("Page 1 of 5");
	await page.keyboard.press("ControlOrMeta+End");
	await expect(status(tool)).toHaveText("Page 5 of 5");
	await expect(pages(tool)).toContainText("Chapter 5");
});

test("keeps the document when a file is none", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, fixtureFile("press", "report.docx"));
	await expect(pages(tool)).toContainText("Quarterly report");
	await openFile(page, tool, fixtureFile("press", "broken.docx"));
	await expect(tool.getByRole("alert")).toHaveText(
		"Press cannot open broken.docx. It is not a document or is damaged.",
	);
	await expect(pages(tool)).toContainText("Quarterly report");
});

test("asks to save changes before a new document", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, fixtureFile("press", "fox.docx"));
	await expect(pages(tool)).toContainText("The quick");
	await page.keyboard.type("New ");
	await expect(pages(tool)).toContainText("New The quick");

	const dialog = tool.getByRole("dialog", { name: "Save changes?" });
	await chooseFromFile(tool, "New");
	await expect(dialog).toContainText("Do you want to save the changes you made to fox.docx?");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect(pages(tool)).toContainText("New The quick");

	const download = page.waitForEvent("download");
	await chooseFromFile(tool, "New");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("fox.docx");
	await expect(tool.getByText("Document1", { exact: true })).toBeVisible();
	await expect(pages(tool)).not.toContainText("The quick");

	await page.keyboard.type("Draft");
	await expect(pages(tool)).toContainText("Draft");
	await chooseFromFile(tool, "New");
	await dialog.getByRole("button", { name: "Don't Save", exact: true }).click();
	await expect(tool.getByText("Document2", { exact: true })).toBeVisible();
	await expect(pages(tool)).not.toContainText("Draft");
});
