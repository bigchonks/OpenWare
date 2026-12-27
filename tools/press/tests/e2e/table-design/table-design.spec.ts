import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const ACCENT = "Grid Table 4 - Accent 1";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const option = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemcheckbox", { name, exact: true });
const style = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

/** Inserts a table of 3 columns and 3 rows, with the cursor in its first cell. */
async function insertTable(tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "3x3 Table").click();
	await expect(cell(tool, 3, 3)).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

/** Opens an item of the Table menu. */
async function openItem(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Table", exact: true }).click();
	await item(tool, name).click();
}

/** The picture of the start of the table's first cell, which no menu covers. */
const picture = async (page: Page, tool: FrameLocator) => {
	const box = await cell(tool, 1, 1).boundingBox();
	if (box === null) throw new Error("The table is not on the page");
	return (await page.screenshot({ clip: { ...box, width: 16, height: box.height - 2 } })).toString(
		"base64",
	);
};

test("turns a style option on from the menu, which checks it", async ({ openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await openItem(tool, "Style Options");
	await expect(option(tool, "Header Row")).toBeChecked();
	await option(tool, "Total Row").click();
	await openItem(tool, "Style Options");
	await expect(option(tool, "Total Row")).toBeChecked();
});

test("shows a style on the table while it is pointed at, and keeps the one that is chosen", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await openItem(tool, "Table Styles");
	await expect(style(tool, "Table Grid")).toBeChecked();
	await expectAccessible(page);
	const before = await picture(page, tool);
	await style(tool, ACCENT).hover();
	await expect.poll(() => picture(page, tool)).not.toBe(before);
	await item(tool, "Clear").hover();
	await expect.poll(() => picture(page, tool)).toBe(before);
	await style(tool, ACCENT).click();
	await expect(pages(tool)).toBeFocused();
	await openItem(tool, "Table Styles");
	await expect(style(tool, ACCENT)).toBeChecked();
	await item(tool, "Clear").click();
	await openItem(tool, "Table Styles");
	await expect(style(tool, ACCENT)).not.toBeChecked();
});

test("applies a style from its right-click menu", async ({ openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await openItem(tool, "Table Styles");
	await style(tool, ACCENT).click({ button: "right" });
	await expect(item(tool, "Set as Default")).toBeDisabled();
	await item(tool, "Apply and Maintain Formatting").click();
	await openItem(tool, "Table Styles");
	await expect(style(tool, ACCENT)).toBeChecked();
});

test("shades the selected cell in a colour of the picker", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const before = await picture(page, tool);
	await openItem(tool, "Shading");
	await item(tool, "Yellow").click();
	await expect.poll(() => picture(page, tool)).not.toBe(before);
	await openItem(tool, "Shading");
	await item(tool, "No Colour").click();
	await expect.poll(() => picture(page, tool)).toBe(before);
});
