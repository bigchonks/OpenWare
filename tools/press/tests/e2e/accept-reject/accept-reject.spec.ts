import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const change = (tool: FrameLocator, name: string) =>
	pages(tool).getByRole("group", { name, exact: true });

/** Types a word, and another one with Track Changes on. */
async function typeTracked(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("One ");
	await page.keyboard.press("Control+Shift+E");
	await page.keyboard.type("two");
	await expect(change(tool, "Inserted by Guest")).toBeVisible();
}

async function openChanges(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Review", exact: true }).click();
	await item(tool, "Changes").click();
}

test("rejects and accepts changes from the Review menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeTracked(page, tool);
	await openChanges(tool);
	await item(tool, "Reject").click();
	await expect(item(tool, "Reject All Changes and Stop Tracking")).toBeVisible();
	await expectAccessible(page);
	await item(tool, "Reject All Changes").click();
	await expect(change(tool, "Inserted by Guest")).toHaveCount(0);
	await expect(tool.getByRole("button", { name: "1 word", exact: true })).toBeVisible();

	await page.keyboard.press("Control+Z");
	await openChanges(tool);
	await item(tool, "Accept").click();
	await item(tool, "Accept All Changes and Stop Tracking").click();
	await expect(change(tool, "Inserted by Guest")).toHaveCount(0);
	await expect(tool.getByRole("button", { name: "2 words", exact: true })).toBeVisible();
	await expect(tool.getByRole("combobox", { name: "Mode" })).toHaveValue("Editing");

	await openChanges(tool);
	await item(tool, "Next Change").click();
	await expect(tool.getByRole("alert")).toContainText("There are no tracked changes");
});

test("accepts a change from the menu that a right-click on it opens", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await typeTracked(page, tool);
	const box = await change(tool, "Inserted by Guest").boundingBox();
	if (box === null) throw new Error("The change is not shown");
	const middle = [box.x + box.width / 2, box.y + box.height / 2] as const;
	await page.mouse.click(...middle, { button: "right" });
	await expect(item(tool, "Reject Change")).toBeVisible();
	await expect(tool.getByRole("menuitemcheckbox", { name: "Track Changes" })).toBeVisible();
	await item(tool, "Accept Change").click();
	await expect(change(tool, "Inserted by Guest")).toHaveCount(0);
	await expect(tool.getByRole("button", { name: "2 words", exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
});
