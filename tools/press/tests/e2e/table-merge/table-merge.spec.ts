import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cells = (tool: FrameLocator) => tool.getByRole("textbox", { name: /^Row \d+, column \d+$/ });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const tableMenu = (tool: FrameLocator) => tool.getByRole("button", { name: "Table", exact: true });

/** Inserts a table of 2 columns and 2 rows with a letter in each cell, from a to d. */
async function insertTable(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "2x2 Table").click();
	await expect(pages(tool)).toBeFocused();
	for (const letter of "abc") {
		await page.keyboard.type(letter);
		await page.keyboard.press("Tab");
	}
	await page.keyboard.type("d");
	await expect(cell(tool, 2, 2)).toHaveText("d");
}

async function selectRow(tool: FrameLocator): Promise<void> {
	await tableMenu(tool).click();
	await item(tool, "Select").click();
	await item(tool, "Select Row").click();
}

test("merges the selected cells from the Table menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await tableMenu(tool).click();
	await expect(item(tool, "Merge Cells")).toBeDisabled();
	await page.keyboard.press("Escape");
	await selectRow(tool);
	await tableMenu(tool).click();
	await item(tool, "Merge Cells").click();
	await expect(cells(tool)).toHaveCount(3);
	await expect(cell(tool, 2, 1)).toContainText("c");
	await expect(cell(tool, 2, 1)).toContainText("d");
	await expect(pages(tool)).toBeFocused();
});

test("splits a cell with the dialog, which stays open on a problem", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await tableMenu(tool).click();
	await item(tool, "Split Cells").click();
	const dialog = tool.getByRole("dialog", { name: "Split Cells" });
	const columns = dialog.getByRole("spinbutton", { name: "Number of columns" });
	await expect(columns).toBeFocused();
	await expect(columns).toHaveValue("2");
	await expect(dialog.getByRole("spinbutton", { name: "Number of rows" })).toHaveValue("1");
	await expect(dialog.getByRole("checkbox", { name: "Merge cells before split" })).toBeDisabled();
	await expectAccessible(page);
	await columns.fill("64");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("The number must be between 1 and 63.");
	await columns.fill("3");
	await dialog.getByRole("spinbutton", { name: "Number of rows" }).fill("2");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(cells(tool)).toHaveCount(10);
	await expect(cell(tool, 2, 2)).toHaveText("d");
	await expect(pages(tool)).toBeFocused();
});

test("offers to merge or to split on a right-click", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const menu = tool.getByRole("menu", { name: "Text", exact: true });
	await selectRow(tool);
	await cell(tool, 2, 1).click({ button: "right" });
	await expect(menu.getByRole("menuitem", { name: "Split Cells", exact: true })).toHaveCount(0);
	await menu.getByRole("menuitem", { name: "Merge Cells", exact: true }).click();
	await expect(cells(tool)).toHaveCount(3);
	await cell(tool, 2, 1).click({ button: "right" });
	await menu.getByRole("menuitem", { name: "Split Cells", exact: true }).click();
	await expect(tool.getByRole("dialog", { name: "Split Cells" })).toBeVisible();
});

test("splits the table with Ctrl+Shift+Enter", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await page.keyboard.press("ControlOrMeta+Shift+Enter");
	await page.keyboard.type("between");
	await expect(cell(tool, 1, 1)).toHaveCount(2);
	await expect(cell(tool, 2, 1)).toHaveCount(0);
	await expect(pages(tool)).toContainText("between");
	await expect(tableMenu(tool)).toBeHidden();
});
