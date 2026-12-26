import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialogOf = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });
const label = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });

/** Numbers three paragraphs, the cursor staying in the last one. */
async function typeList(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Numbering", exact: true }).click();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Milk");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Eggs");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Flour");
	await expect(label(tool, "3.")).toBeVisible();
}

async function openNumbering(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await item(tool, "Numbering").click();
}

test("restarts, continues and sets the numbers of a list", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeList(page, tool);
	await openNumbering(tool);
	await expect(item(tool, "Continue Numbering")).toBeDisabled();
	await item(tool, "Restart at 1").click();
	await expect(label(tool, "3.")).toHaveCount(0);
	await expect(label(tool, "1.")).toHaveCount(2);
	await openNumbering(tool);
	await item(tool, "Continue Numbering").click();
	await expect(label(tool, "3.")).toBeVisible();

	await pages(tool).getByText("Flour").click({ button: "right" });
	await item(tool, "Set Numbering Value").click();
	const dialog = dialogOf(tool, "Set Numbering Value");
	const value = dialog.getByRole("spinbutton", { name: "Set value to" });
	const advance = dialog.getByRole("checkbox", { name: "Advance value (skip numbers)" });
	await expect(dialog.getByRole("radio", { name: "Start new list" })).toBeChecked();
	await expect(value).toHaveValue("3");
	await expect(advance).toBeDisabled();
	await expectAccessible(page);
	await dialog.getByRole("radio", { name: "Continue from previous list" }).check();
	await expect(value).toBeDisabled();
	await advance.check();
	await value.fill("40000");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("Set value to must be between 0 and 32767.");
	await value.fill("8");
	await expect(dialog.getByText("9.", { exact: true })).toBeVisible();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(label(tool, "8.")).toBeVisible();
});

test("adjusts the indents of a list", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeList(page, tool);
	await openNumbering(tool);
	await item(tool, "Adjust List Indents").click();
	const dialog = dialogOf(tool, "Adjust List Indents");
	const box = (name: string) => dialog.getByRole("spinbutton", { name, exact: true });
	const stop = dialog.getByRole("checkbox", { name: "Add tab stop at" });
	await expect(box("Number position")).toHaveValue("0.64");
	await expect(box("Text indent")).toHaveValue("1.27");
	await expect(box("Tab stop position")).toBeDisabled();
	await stop.check();
	await expect(box("Tab stop position")).toHaveValue("1.27");
	await expectAccessible(page);
	await stop.uncheck();
	const leftOf = async (text: string) => (await label(tool, text).boundingBox())?.x ?? 0;
	const before = await leftOf("Eggs");
	await box("Text indent").fill("4");
	await dialog.getByRole("combobox", { name: "Follow number with" }).selectOption("Tab character");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect.poll(() => leftOf("Eggs")).toBeGreaterThan(before + 50);
	await expect(pages(tool)).toBeFocused();
});
