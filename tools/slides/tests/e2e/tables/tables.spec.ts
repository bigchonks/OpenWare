import { expect, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const table = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Table 3", exact: true });
const cell = (tool: FrameLocator, row: number, column: number) =>
	table(tool).getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const selectedCells = (tool: FrameLocator) => table(tool).locator(".table-view__cell--selected");

/** Inserts a table with the grid of the Drawing toolbar. */
async function insertTable(tool: FrameLocator, size: string): Promise<void> {
	await button(tool, "Insert Table").click();
	await item(tool, `${size} Table`).click();
	await expect(table(tool)).toBeVisible();
}

/** Drags from the middle of one cell to that of another. */
async function dragCells(
	page: Page,
	tool: FrameLocator,
	from: readonly [number, number],
	to: readonly [number, number],
): Promise<void> {
	const [start, end] = [
		await cell(tool, ...from).boundingBox(),
		await cell(tool, ...to).boundingBox(),
	];
	if (start === null || end === null) throw new Error("The cells are not shown");
	await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
	await page.mouse.down();
	await page.mouse.move(end.x + end.width / 2, end.y + end.height / 2, { steps: 6 });
	await page.mouse.up();
}

test("inserts a table with the grid of the Insert menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Insert").click();
	await item(tool, "Table").click();
	await expect(item(tool, "10x8 Table")).toBeInViewport({ ratio: 1 });
	await expect(item(tool, "Draw Table")).toBeDisabled();
	await item(tool, "4x3 Table").hover();
	await expect(tool.locator(".table-grid__cell--inserted")).toHaveCount(12);
	await item(tool, "4x3 Table").click();
	await expect(table(tool).getByRole("textbox")).toHaveCount(12);
	await page.keyboard.type("Region");
	await expect(cell(tool, 1, 1)).toHaveText("Region");
});

test("chooses a size in the grid with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Insert Table").focus();
	await page.keyboard.press("Enter");
	await expect(item(tool, "1x1 Table")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await expect(item(tool, "2x2 Table")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(table(tool).getByRole("textbox")).toHaveCount(4);
});

test("asks for the size of a table in a dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const dialog = tool.getByRole("dialog", { name: "Insert Table" });
	const columns = dialog.getByRole("spinbutton", { name: "Number of columns" });
	const rows = dialog.getByRole("spinbutton", { name: "Number of rows" });
	await button(tool, "Insert").click();
	await item(tool, "Table").click();
	await item(tool, "Insert Table").click();
	await expect(columns).toHaveValue("5");
	await expect(rows).toHaveValue("2");
	await columns.fill("76");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(table(tool)).toHaveCount(0);

	await button(tool, "Insert Table").click();
	await item(tool, "Insert Table").click();
	await expect(columns).toHaveValue("5");
	await columns.fill("3");
	await rows.fill("4");
	await page.keyboard.press("Enter");
	await expect(dialog).toBeHidden();
	await expect(table(tool).getByRole("textbox")).toHaveCount(12);
	await expect(cell(tool, 1, 1)).toBeFocused();
});

test("types in the cells and moves between them with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool, "2x2");
	await cell(tool, 1, 2).click();
	await page.keyboard.type("Sales");
	await page.keyboard.press("Tab");
	await page.keyboard.type("North");
	await page.keyboard.press("Shift+Tab");
	await page.keyboard.type("Total");
	await expect(cell(tool, 1, 2)).toHaveText("Total");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.type("12");
	await expect(cell(tool, 2, 2)).toHaveText("12");
	await page.keyboard.press("Enter");
	await page.keyboard.press("ArrowUp");
	await expect(cell(tool, 2, 2)).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await expect(cell(tool, 1, 2)).toBeFocused();
	await cell(tool, 2, 2).click();
	await page.keyboard.press("Tab");
	await page.keyboard.type("South");
	await expect(cell(tool, 3, 1)).toHaveText("South");
	await expect(cell(tool, 2, 1)).toHaveText("North");
});

test("selects cells by dragging and with the Table menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool, "4x4");
	await dragCells(page, tool, [2, 2], [3, 4]);
	await expect(selectedCells(tool)).toHaveCount(6);
	await button(tool, "Bold").click();
	await expect(selectedCells(tool)).toHaveCount(6);
	await cell(tool, 2, 2).click();
	await expect(selectedCells(tool)).toHaveCount(0);

	await button(tool, "Table").click();
	await item(tool, "Select").click();
	await item(tool, "Select Column").click();
	await expect(selectedCells(tool)).toHaveCount(4);
	await cell(tool, 3, 3).click();
	await button(tool, "Table").click();
	await item(tool, "Select").click();
	await item(tool, "Select Table").click();
	await expect(selectedCells(tool)).toHaveCount(16);
});

test("selects a table by its edge as an object and moves it", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool, "3x2");
	const before = await table(tool).boundingBox();
	if (before === null) throw new Error("The table is not shown");
	await page.mouse.move(before.x + before.width / 3, before.y);
	await page.mouse.down();
	await page.mouse.move(before.x + before.width / 3, before.y + 60, { steps: 4 });
	await page.mouse.up();
	await expect
		.poll(async () => (await table(tool).boundingBox())?.y)
		.toBeGreaterThan(before.y + 40);
	// The first leaves the text of the cell, and the second the table.
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(button(tool, "Table")).toHaveCount(0);

	// Without the Table menu the menu bar takes one row less, which moves the slide.
	const after = await table(tool).boundingBox();
	if (after === null) throw new Error("The table is not shown");
	await page.mouse.click(after.x + after.width / 3, after.y);
	await button(tool, "Table").click();
	await item(tool, "Select").click();
	await expect(item(tool, "Select Table")).toBeEnabled();
	await expect(item(tool, "Select Row")).toBeDisabled();
});
