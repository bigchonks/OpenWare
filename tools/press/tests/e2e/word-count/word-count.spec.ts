import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Word Count" });
const count = (tool: FrameLocator, text: string) =>
	tool.getByRole("button", { name: text, exact: true });

test("counts words as they are typed and lists the counts", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await expect(count(tool, "0 words")).toBeVisible();
	await page.keyboard.type("The quick fox");
	await expect(count(tool, "3 words")).toBeVisible();

	await page.keyboard.press("Control+Shift+G");
	await expect(dialog(tool)).toBeVisible();
	await expect(dialog(tool).getByRole("definition")).toHaveText(["1", "3", "11", "13", "1", "1"]);
	await expectAccessible(page);
	const notes = dialog(tool).getByRole("checkbox", {
		name: "Include textboxes, footnotes and endnotes",
	});
	await expect(notes).toBeChecked();
	await notes.uncheck();
	await dialog(tool).getByRole("button", { name: "Close" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expectAccessible(page);
});

test("opens from the Review menu and the status bar", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One two");
	await page.keyboard.press("Control+Shift+ArrowLeft");
	await tool.getByRole("button", { name: "Review", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Word Count", exact: true }).click();
	await expect(dialog(tool).getByRole("definition").nth(1)).toHaveText("1");
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();

	await count(tool, "1 of 2 words").click();
	await expect(dialog(tool)).toBeVisible();
	await expectAccessible(page);
});
