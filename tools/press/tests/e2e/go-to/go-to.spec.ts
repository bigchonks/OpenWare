import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const dialogOf = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Find and Replace" });

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

test("goes to pages by number and from one to the next", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "long.docx");
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Go To", exact: true }).click();
	const dialog = dialogOf(tool);
	const box = dialog.getByRole("combobox", { name: "Enter page number" });
	const previous = dialog.getByRole("button", { name: "Previous" });
	await expect(dialog.getByRole("tab", { name: "Go To" })).toHaveAttribute("aria-selected", "true");
	await expect(box).toBeFocused();
	await expectAccessible(page);

	await dialog.getByRole("button", { name: "Next" }).click();
	await expect(status(tool)).toHaveText("Page 2 of 5");
	await previous.click();
	await expect(status(tool)).toHaveText("Page 1 of 5");
	await box.fill("+3");
	await expect(previous).toBeDisabled();
	await dialog.getByRole("button", { name: "Go To" }).click();
	await expect(status(tool)).toHaveText("Page 4 of 5");
	await box.fill("3");
	await box.press("Enter");
	await expect(status(tool)).toHaveText("Page 3 of 5");
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("goes to items by name and tells which the document has none of", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "extra.docx");
	await page.keyboard.press("ControlOrMeta+g");
	const dialog = dialogOf(tool);
	const list = dialog.getByRole("listbox", { name: "Go to what" });
	await expect(list.getByRole("option")).toHaveCount(12);
	await list.getByRole("option", { name: "Bookmark" }).click();
	const name = dialog.getByRole("combobox", { name: "Enter bookmark name" });
	await name.fill("Middle");
	await name.press("Enter");
	await expect(dialog.getByRole("alert")).toHaveText("There is no bookmark named Middle.");
	await expectAccessible(page);
	await list.focus();
	await page.keyboard.press("ArrowDown");
	await expect(dialog.getByRole("combobox", { name: "Enter reviewer's name" })).toHaveValue("");
	await page.keyboard.press("End");
	await page.keyboard.press("ArrowUp");
	await dialog.getByRole("button", { name: "Next" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("The document has no equation.");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
});
