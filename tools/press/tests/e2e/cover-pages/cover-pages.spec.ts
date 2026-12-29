import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openInsert(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
}

async function openGallery(tool: FrameLocator): Promise<void> {
	await openInsert(tool);
	await item(tool, "Cover Page").click();
}

async function start(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
}

test("puts a cover page of the gallery before the text, changes it and removes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await start(page, tool);
	await openGallery(tool);
	await expect(item(tool, "Ruled")).toBeVisible();
	await expectAccessible(page);
	await item(tool, "Margin Bar").click();
	await expect(pages(tool)).toContainText("[Document title]");
	await expect(status(tool)).toHaveText("Page 2 of 2");
	await expect(pages(tool)).toBeFocused();

	await openGallery(tool);
	await item(tool, "Centred").click();
	await expect(status(tool)).toHaveText("Page 2 of 2");
	await openGallery(tool);
	await item(tool, "Remove Current Cover Page").click();
	await expect(pages(tool)).not.toContainText("[Document title]");
	await expect(status(tool)).toHaveText("Page 1 of 1");
});

test("adds a blank page at the cursor", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await openInsert(tool);
	await item(tool, "Blank Page").click();
	await expect(status(tool)).toHaveText("Page 2 of 3");
	await expect(pages(tool)).toBeFocused();
});
