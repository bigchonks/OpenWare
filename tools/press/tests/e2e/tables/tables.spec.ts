import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });

/** Opens the Table submenu of the Insert menu. */
async function openTables(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
}

test("inserts a table from the grid and types in its cells", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openTables(tool);
	await item(tool, "3x2 Table").hover();
	await expect(tool.locator(".menu-list__size--lit")).toHaveCount(6);
	await expectAccessible(page);
	await item(tool, "3x2 Table").click();
	await expect(pages(tool)).toBeFocused();
	await expect(tool.getByRole("group", { name: "Table 1" }).getByRole("textbox")).toHaveCount(6);

	await page.keyboard.type("One");
	await page.keyboard.press("Tab");
	await page.keyboard.type("Two");
	await expect(cell(tool, 1, 1)).toHaveText("One");
	await expect(cell(tool, 1, 2)).toHaveText("Two");
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.type("First");
	await expect(cell(tool, 1, 1)).toHaveText("First");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.type("Below");
	await expect(cell(tool, 2, 1)).toHaveText("Below");
	await cell(tool, 2, 3).click();
	await page.keyboard.type("Last");
	await expect(cell(tool, 2, 3)).toHaveText("Last");
	await page.keyboard.press("Tab");
	await expect(cell(tool, 3, 1)).toBeVisible();
	await expectAccessible(page);
});

test("walks the grid with the arrow keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openTables(tool);
	await expect(item(tool, "1x1 Table")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await expect(item(tool, "2x2 Table")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(cell(tool, 2, 2)).toBeVisible();
});

test("asks for the size of a table in the Insert Table dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openTables(tool);
	await item(tool, "Insert Table").click();
	const dialog = tool.getByRole("dialog", { name: "Insert Table" });
	const columns = dialog.getByRole("spinbutton", { name: "Number of columns" });
	await expect(columns).toHaveValue("5");
	await expect(dialog.getByRole("spinbutton", { name: "Number of rows" })).toHaveValue("2");
	await expect(dialog.getByRole("radio", { name: "Fixed column width" })).toBeChecked();
	const width = dialog.getByRole("spinbutton", { name: "Column width" });
	await expect(width).toHaveValue("Auto");
	await expectAccessible(page);

	await columns.fill("64");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(tool.getByRole("alert")).toHaveText("The number must be between 1 and 63.");
	await columns.fill("2");
	await width.fill("3");
	await dialog.getByRole("checkbox", { name: "Remember dimensions for new tables" }).check();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect(cell(tool, 2, 2)).toBeVisible();

	await openTables(tool);
	await item(tool, "Insert Table").click();
	await expect(columns).toHaveValue("2");
	await expect(width).toHaveValue("3 cm");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
});

test("shows the Table menu while the cursor is in a table", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const menu = tool.getByRole("button", { name: "Table", exact: true });
	await expect(pages(tool)).toBeFocused();
	await expect(menu).toBeHidden();
	await openTables(tool);
	await item(tool, "2x1 Table").click();
	await menu.click();
	await item(tool, "Next Cell").click();
	await page.keyboard.type("Two");
	await expect(cell(tool, 1, 2)).toHaveText("Two");
});
