import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openLong(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", "long.docx"));
	await expect(tool.getByText("long.docx", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

/** How far the dots before the first page number are above the bottom of that number, in pixels. */
async function leaderRise(tool: FrameLocator): Promise<number> {
	const leader = pages(tool).locator(".line-view__text--led").first();
	return leader.evaluate((dots) => {
		const number = dots.nextElementSibling ?? dots;
		return number.getBoundingClientRect().bottom - dots.getBoundingClientRect().bottom;
	});
}

/** Opens References > Table of Contents. */
async function openMenu(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "References", exact: true }).click();
	await item(tool, "Table of Contents").click();
}

test("inserts a table of contents and updates it from its frame", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openLong(page, tool);
	await openMenu(tool);
	await expect(item(tool, "Remove Table of Contents")).toBeDisabled();
	await item(tool, "Automatic Table 1").click();
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Page 1 of 6");
	const frame = tool.getByRole("group", { name: "Table of Contents" });
	await expect(frame).toBeVisible();
	expect(await leaderRise(tool)).toBeGreaterThan(0);
	await expectAccessible(page);

	await frame.getByRole("button", { name: "Update Table" }).click();
	const dialog = tool.getByRole("dialog", { name: "Update Table of Contents" });
	await expect(dialog.getByRole("radio", { name: "Update page numbers only" })).toBeChecked();
	await expectAccessible(page);
	await dialog.getByRole("radio", { name: "Update entire table" }).check();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("updates a table of contents with F9, changes its design and removes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openLong(page, tool);
	await openMenu(tool);
	await item(tool, "Automatic Table 1").click();
	const frame = tool.getByRole("group", { name: "Table of Contents" });
	await expect(frame).toBeVisible();

	await page.keyboard.press("F9");
	const dialog = tool.getByRole("dialog", { name: "Update Table of Contents" });
	await expect(dialog).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();

	await frame.getByRole("button", { name: "Table of Contents" }).click();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(pages(tool).getByText("Table of Contents", { exact: true }).first()).toBeVisible();
	await openMenu(tool);
	await item(tool, "Remove Table of Contents").click();
	await expect(frame).toHaveCount(0);
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Page 1 of 5");
});

test("puts a paragraph in the table of contents with Add Text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plans");
	const level = (name: string) => tool.getByRole("menuitemradio", { name, exact: true });
	await openMenu(tool);
	await item(tool, "Add Text").click();
	await expect(level("Do Not Show in Table of Contents")).toBeChecked();
	await level("Level 2").click();
	await openMenu(tool);
	await item(tool, "Add Text").click();
	await expect(level("Level 2")).toBeChecked();
});
