import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openReport(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("press", "report.docx"));
	await expect(tool.getByRole("textbox", { name: "Document" })).toContainText("Quarterly report");
}

async function openDialog(tool: FrameLocator) {
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Export", exact: true }).click();
	await tool.getByRole("menuitem", { name: "PDF", exact: true }).click();
	return tool.getByRole("dialog", { name: "Export to PDF" });
}

test("exports the document under the name given, which it does not take itself", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	const dialog = await openDialog(tool);
	const name = dialog.getByRole("textbox", { name: "File name" });
	await expect(name).toHaveValue("report");
	await expect(name).toBeFocused();
	await expect(dialog.getByRole("radio", { name: "All", exact: true })).toBeChecked();
	await expect(dialog.getByRole("radio", { name: "Selection", exact: true })).toBeDisabled();
	await expect(dialog.getByRole("combobox", { name: "Scale to paper size" })).toHaveValue("none");
	await expect(dialog.getByRole("checkbox", { name: "Document properties" })).toBeChecked();

	await name.fill("Results");
	await dialog.getByRole("combobox", { name: "Pages per sheet" }).selectOption("2");
	await dialog.getByRole("checkbox", { name: "Create bookmarks using headings" }).check();
	const download = page.waitForEvent("download");
	await dialog.getByRole("button", { name: "Export", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("Results.pdf");
	await expect(dialog).toBeHidden();
	await expect(tool.getByText("report.docx", { exact: true })).toBeVisible();
});

test("stays open on a problem with the pages, and closes without exporting", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await page.keyboard.press("ControlOrMeta+a");
	const dialog = await openDialog(tool);
	await expect(dialog.getByRole("radio", { name: "Selection", exact: true })).toBeEnabled();
	await dialog.getByRole("textbox", { name: "Page numbers" }).fill("9");
	await expect(dialog.getByRole("radio", { name: "Pages", exact: true })).toBeChecked();
	await dialog.getByRole("button", { name: "Export", exact: true }).click();
	await expect(tool.getByRole("alert")).toHaveText(
		"Type page numbers from 1 to 1, such as 1, 3 or 5-12.",
	);
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(dialog).toBeHidden();
});
