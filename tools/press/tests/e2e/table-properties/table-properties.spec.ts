import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialogNamed = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });
const button = (within: Locator, name: string) => within.getByRole("button", { name, exact: true });
const number = (within: Locator, name: string) =>
	within.getByRole("spinbutton", { name, exact: true });

/** Inserts a table of 2 columns and 2 rows, with the cursor in its first cell. */
async function insertTable(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "2x2 Table").click();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Quarter");
	await expect(cell(tool, 1, 1)).toContainText("Quarter");
}

/** Opens the dialog at one of its tabs. */
async function openTab(tool: FrameLocator, tab: string): Promise<Locator> {
	await tool.getByRole("button", { name: "Table", exact: true }).click();
	await item(tool, "Table Properties").click();
	const dialog = dialogNamed(tool, "Table Properties");
	await dialog.getByRole("tab", { name: tab, exact: true }).click();
	return dialog;
}

const leftOf = async (tool: FrameLocator) => (await cell(tool, 1, 1).boundingBox())?.x ?? 0;
const widthOf = async (tool: FrameLocator) => (await cell(tool, 1, 1).boundingBox())?.width ?? 0;

const topOf = async (tool: FrameLocator) => (await cell(tool, 1, 1).boundingBox())?.y ?? 0;

test("makes a table half as wide as the text and centres it", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const [left, width] = [await leftOf(tool), await widthOf(tool)];
	const dialog = await openTab(tool, "Table");
	await expect(dialog.getByRole("radio", { name: "Left" })).toBeChecked();
	await expect(dialog.getByRole("radio", { name: "None" })).toBeChecked();
	await expectAccessible(page);
	const ticked = dialog.getByRole("checkbox", { name: "Preferred width" });
	await ticked.setChecked(true);
	await dialog.getByRole("combobox", { name: "Measure in" }).selectOption("Per cent");
	await number(dialog, "Width").fill("50");
	await dialog.getByRole("radio", { name: "Centre" }).check();
	await expect(number(dialog, "Indent from left")).toBeDisabled();
	await button(dialog, "OK").click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect.poll(() => leftOf(tool)).toBeGreaterThan(left + 10);
	expect(await widthOf(tool)).toBeLessThan(width * 0.6);
	await openTab(tool, "Table");
	await expect(number(dialog, "Width")).toHaveValue("50");
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
});

test("places a table that text goes round", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const dialog = await openTab(tool, "Table");
	await button(dialog, "Positioning").click();
	const placing = dialogNamed(tool, "Table Positioning");
	const across = placing.getByRole("group", { name: "Horizontal" });
	const down = placing.getByRole("group", { name: "Vertical" });
	const position = (part: Locator) => part.getByRole("combobox", { name: "Position" });
	await expect(position(across)).toHaveValue("Left");
	await expect(position(down)).toHaveValue("0 cm");
	await expect(number(placing, "Left")).toHaveValue("0.32");
	await expectAccessible(page);
	await position(across).fill("5");
	await across.getByRole("combobox", { name: "Relative to" }).selectOption("Page");
	await position(down).click();
	await down.getByRole("option", { name: "Bottom" }).click();
	await expect(down.getByRole("combobox", { name: "Relative to" })).toHaveValue("margin");
	await expect(placing.getByRole("checkbox", { name: "Move with text" })).not.toBeChecked();
	await button(placing, "OK").click();
	await expect(placing).toBeHidden();
	await expect(dialog.getByRole("radio", { name: "Around" })).toBeChecked();
	const [left, top] = [await leftOf(tool), await topOf(tool)];
	await button(dialog, "OK").click();
	await expect(dialog).toBeHidden();
	await expect.poll(() => topOf(tool)).toBeGreaterThan(top + 200);
	await expect.poll(() => leftOf(tool)).toBeGreaterThan(left + 50);
	await openTab(tool, "Table");
	await button(dialog, "Positioning").click();
	await expect(position(across)).toHaveValue("5 cm");
	await button(placing, "Cancel").click();
	await dialog.getByRole("radio", { name: "None" }).check();
	await button(dialog, "OK").click();
	await expect.poll(() => leftOf(tool)).toBeCloseTo(left, 0);
});

test("goes from row to row and from column to column", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const dialog = await openTab(tool, "Row");
	const header = dialog.getByRole("checkbox", { name: /^Repeat as header row/ });
	await expect(button(dialog, "Previous Row")).toBeDisabled();
	await expect(dialog.getByRole("checkbox", { name: /^Allow row/ })).toBeChecked();
	await header.check();
	await dialog.getByRole("checkbox", { name: "Specify height" }).check();
	await number(dialog, "Height").fill("3");
	await dialog.getByRole("combobox", { name: "Row height is" }).selectOption("Exactly");
	await expectAccessible(page);
	await button(dialog, "Next Row").click();
	await expect(dialog.getByRole("status")).toHaveText("Row 2");
	await expect(header).toBeDisabled();
	await expect(dialog.getByRole("checkbox", { name: "Specify height" })).not.toBeChecked();
	await button(dialog, "Previous Row").click();
	await expect(header).toBeChecked();
	await expect(number(dialog, "Height")).toHaveValue("3");
	await dialog.getByRole("tab", { name: "Column" }).click();
	await expect(dialog.getByRole("checkbox", { name: "Preferred width" })).toBeChecked();
	await expectAccessible(page);
	await button(dialog, "Cancel").click();
	await cell(tool, 1, 1).click();
	await openTab(tool, "Column");
	await number(dialog, "Width").fill("4");
	await button(dialog, "Next Column").click();
	await expect(dialog.getByRole("status")).toHaveText("Column 2");
	await expect(button(dialog, "Next Column")).toBeDisabled();
	await button(dialog, "Previous Column").click();
	await expect(number(dialog, "Width")).toHaveValue("4");
});

test("anchors the text of a cell and opens the dialogs behind its buttons", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const dialog = await openTab(tool, "Cell");
	await dialog.getByRole("radio", { name: "Bottom" }).check();
	await expectAccessible(page);
	await button(dialog, "Options").click();
	const cellOptions = dialogNamed(tool, "Cell Options");
	await expect(cellOptions).toBeVisible();
	await button(cellOptions, "Cancel").click();
	await expect(dialog.getByRole("radio", { name: "Bottom" })).toBeChecked();
	await dialog.getByRole("tab", { name: "Table" }).click();
	await button(dialog, "Options").click();
	const tableOptions = dialogNamed(tool, "Table Options");
	await expect(tableOptions).toBeVisible();
	await button(tableOptions, "Cancel").click();
	await button(dialog, "Borders and Shading").click();
	const borders = dialogNamed(tool, "Borders and Shading");
	await expect(borders.getByRole("combobox", { name: "Apply to" })).toHaveValue("Table");
	await button(borders, "Cancel").click();
	await button(dialog, "OK").click();
	await openTab(tool, "Cell");
	await expect(dialog.getByRole("radio", { name: "Bottom" })).toBeChecked();
});

test("keeps the alternative text of a table, and shows a problem in the dialog", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const dialog = await openTab(tool, "Alt Text");
	await dialog.getByRole("textbox", { name: "Title" }).fill("Sales");
	await dialog.getByRole("textbox", { name: "Description" }).fill("Sales by region");
	await expectAccessible(page);
	await dialog.getByRole("tab", { name: "Column" }).click();
	await number(dialog, "Width").fill("90");
	await button(dialog, "OK").click();
	await expect(dialog.getByRole("alert")).toContainText("The measurement must be between");
	await number(dialog, "Width").fill("4");
	await button(dialog, "OK").click();
	await expect(dialog).toBeHidden();
	await openTab(tool, "Alt Text");
	await expect(dialog.getByRole("textbox", { name: "Title" })).toHaveValue("Sales");
	await expect(dialog.getByRole("textbox", { name: "Description" })).toHaveValue("Sales by region");
});
