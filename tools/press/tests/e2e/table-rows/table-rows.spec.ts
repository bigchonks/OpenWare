import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const cells = (tool: FrameLocator) => tool.getByRole("textbox", { name: /^Row \d+, column \d+$/ });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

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

async function chooseInTable(tool: FrameLocator, submenu: string, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Table", exact: true }).click();
	await item(tool, submenu).click();
	await item(tool, name).click();
}

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

test("inserts and deletes rows and columns from the Table menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await chooseInTable(tool, "Insert", "Insert Row Above");
	await expect(cell(tool, 3, 2)).toHaveText("d");
	await chooseInTable(tool, "Insert", "Insert Row Below");
	await expect(cell(tool, 4, 2)).toHaveText("d");
	await chooseInTable(tool, "Insert", "Insert Column Left");
	await expect(cells(tool)).toHaveCount(16);
	await chooseInTable(tool, "Delete", "Delete Columns");
	await expect(cells(tool)).toHaveCount(8);
	await chooseInTable(tool, "Delete", "Delete Rows");
	await expect(cells(tool)).toHaveCount(6);
	await expect(pages(tool)).toBeFocused();
	await chooseInTable(tool, "Delete", "Delete Table");
	await expect(cells(tool)).toHaveCount(0);
	await expect(tool.getByRole("button", { name: "Table", exact: true })).toBeHidden();
	await page.keyboard.press("ControlOrMeta+Z");
	await expect(cells(tool)).toHaveCount(6);
});

test("inserts and deletes cells with the dialogs", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await chooseInTable(tool, "Insert", "Insert Cells");
	const inserting = tool.getByRole("dialog", { name: "Insert Cells" });
	await expect(inserting.getByRole("radio", { name: "Shift cells down" })).toBeFocused();
	await expect(inserting.getByRole("radio", { name: "Shift cells down" })).toBeChecked();
	await expect(inserting.getByRole("radio")).toHaveCount(4);
	await expectAccessible(page);
	await inserting.getByRole("radio", { name: "Shift cells right" }).check();
	await inserting.getByRole("button", { name: "OK" }).click();
	await expect(inserting).toBeHidden();
	await expect(cell(tool, 2, 3)).toHaveText("d");
	await expect(pages(tool)).toBeFocused();

	await page.keyboard.press("Backspace");
	const deleting = tool.getByRole("dialog", { name: "Delete Cells" });
	await expect(deleting.getByRole("radio", { name: "Shift cells left" })).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(deleting).toBeHidden();
	await expect(cells(tool)).toHaveCount(5);
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Enter");
	await expect(deleting).toBeHidden();
	await expect(cell(tool, 2, 2)).toHaveText("d");
	await expect(cells(tool)).toHaveCount(4);
});

test("Backspace deletes a selected row", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await chooseInTable(tool, "Select", "Select Row");
	await page.keyboard.press("Backspace");
	await expect(cells(tool)).toHaveCount(2);
	await expect(cell(tool, 1, 2)).toHaveText("b");
});

test("inserts a row and a column with the buttons at the table's edges", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const insertRow = tool.getByRole("button", { name: "Insert row", exact: true });
	const insertColumn = tool.getByRole("button", { name: "Insert column", exact: true });
	const lower = await boxOf(cell(tool, 2, 1));
	await page.mouse.move(lower.x - 6, lower.y);
	await expectAccessible(page);
	await insertRow.click();
	await expect(cell(tool, 3, 1)).toHaveText("c");
	await expect(pages(tool)).toBeFocused();

	const corner = await boxOf(cell(tool, 1, 1));
	await page.mouse.move(corner.x - 6, corner.y + 2);
	await insertRow.click();
	await expect(cell(tool, 2, 1)).toHaveText("a");

	await page.mouse.move(corner.x + corner.width, corner.y - 6);
	await insertColumn.click();
	await expect(cell(tool, 2, 3)).toHaveText("b");
	await page.mouse.move(corner.x + 2, corner.y - 6);
	await insertColumn.click();
	await expect(cell(tool, 2, 2)).toHaveText("a");
	await expect(cells(tool)).toHaveCount(16);
});

test("offers the commands of a cell on a right-click", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const menu = tool.getByRole("menu", { name: "Text", exact: true });
	await cell(tool, 1, 1).click({ button: "right" });
	await expect(menu.getByRole("menuitem", { name: "Delete Cells", exact: true })).toBeVisible();
	await item(tool, "Insert").click();
	await expectAccessible(page);
	await item(tool, "Insert Rows Below").click();
	await expect(cell(tool, 3, 1)).toHaveText("c");
	await chooseInTable(tool, "Select", "Select Table");
	await cell(tool, 1, 1).click({ button: "right" });
	await expect(menu.getByRole("menuitem", { name: "Delete Cells", exact: true })).toHaveCount(0);
	await menu.getByRole("menuitem", { name: "Delete Table", exact: true }).click();
	await expect(cells(tool)).toHaveCount(0);
});
