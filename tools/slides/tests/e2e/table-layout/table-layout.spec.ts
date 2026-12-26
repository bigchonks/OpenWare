import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const table = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Table 3", exact: true });
const cells = (tool: FrameLocator) => table(tool).getByRole("textbox");
const cell = (tool: FrameLocator, row: number, column: number) =>
	table(tool).getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const selectedCells = (tool: FrameLocator) => table(tool).locator(".table-view__cell--selected");

async function insertTable(tool: FrameLocator): Promise<void> {
	await button(tool, "Insert Table").click();
	await item(tool, "3x3 Table").click();
	await expect(cells(tool)).toHaveCount(9);
}

/** Chooses an item of the Table menu by the names on the way to it. */
async function choose(tool: FrameLocator, ...names: readonly string[]): Promise<void> {
	await button(tool, "Table").click();
	for (const name of names) await item(tool, name).click();
}

test("adds and deletes rows and columns with the Table menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await cell(tool, 2, 1).click();
	await page.keyboard.type("Two");
	await choose(tool, "Insert", "Insert Row Above");
	await expect(cell(tool, 3, 1)).toHaveText("Two");
	await expect(cell(tool, 3, 1)).toBeFocused();
	await page.keyboard.type("!");
	await expect(cell(tool, 3, 1)).toHaveText("Two!");
	await choose(tool, "Insert", "Insert Column Left");
	await expect(cell(tool, 3, 2)).toHaveText("Two!");
	await choose(tool, "Delete", "Delete Rows");
	await expect(cells(tool)).toHaveCount(12);
	await choose(tool, "Delete", "Delete Table");
	await expect(table(tool)).toHaveCount(0);
});

test("merges the selected cells and splits a cell in the dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await button(tool, "Table").click();
	await expect(item(tool, "Merge Cells")).toBeDisabled();
	await page.keyboard.press("Escape");
	await choose(tool, "Select", "Select Row");
	await choose(tool, "Merge Cells");
	await expect(cells(tool)).toHaveCount(7);
	await expect(cell(tool, 1, 1)).toBeFocused();

	const dialog = tool.getByRole("dialog", { name: "Split Cells" });
	const columns = dialog.getByRole("spinbutton", { name: "Number of columns" });
	const rows = dialog.getByRole("spinbutton", { name: "Number of rows" });
	await cell(tool, 2, 2).click();
	await choose(tool, "Split Cells");
	await expect(columns).toHaveValue("2");
	await expect(rows).toHaveValue("1");
	await columns.fill("76");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toBeVisible();
	await columns.fill("3");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(cells(tool)).toHaveCount(9);
	await expect(cell(tool, 2, 2)).toBeFocused();
	await choose(tool, "Split Cells");
	await expect(columns).toHaveValue("2");
});

test("offers the cells' actions on a right-click", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	const menu = tool.getByRole("menu", { name: "Table cell" });
	await cell(tool, 2, 3).click({ button: "right" });
	await expect(menu.getByRole("menuitem", { name: "Merge Cells" })).toBeDisabled();
	await menu.getByRole("menuitem", { name: "Delete Columns" }).click();
	await expect(cells(tool)).toHaveCount(6);

	await cell(tool, 2, 1).click();
	await choose(tool, "Select", "Select Row");
	await cell(tool, 2, 1).click({ button: "right" });
	await expect(selectedCells(tool)).toHaveCount(2);
	await menu.getByRole("menuitem", { name: "Merge Cells" }).click({ button: "right" });
	await expect(selectedCells(tool)).toHaveCount(2);
	await page.keyboard.press("Escape");
	await expect(menu).toBeHidden();
	await cell(tool, 1, 2).click({ button: "right" });
	await expect(selectedCells(tool)).toHaveCount(0);
	await menu.getByRole("menuitem", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Insert Row Above" }).click();
	await expect(cells(tool)).toHaveCount(8);
	await choose(tool, "Select", "Select Row");
	await cell(tool, 2, 2).click({ button: "right" });
	await menu.getByRole("menuitem", { name: "Merge Cells" }).click();
	await expect(cells(tool)).toHaveCount(7);
});
