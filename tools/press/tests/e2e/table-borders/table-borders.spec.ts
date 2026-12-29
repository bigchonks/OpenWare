import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const toggle = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemcheckbox", { name, exact: true });
const lines = (tool: FrameLocator, row: number, column: number, colour: string) =>
	cell(tool, row, column).locator(`.border-lines path[stroke="${colour}"]`);

const RED = "#FF0000";

/** Inserts a table of 3 columns and 3 rows, with the cursor in its first cell. */
async function insertTable(tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "3x3 Table").click();
	await expect(cell(tool, 3, 3)).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

async function openTableMenu(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Table", exact: true }).click();
}

async function choosePenColour(tool: FrameLocator, name: string): Promise<void> {
	await openTableMenu(tool);
	await item(tool, "Pen Colour").click();
	await item(tool, name).click();
}

/** The middle of the bottom of a cell. */
async function bottomOf(tool: FrameLocator, row: number, column: number) {
	const box = await cell(tool, row, column).boundingBox();
	if (box === null) throw new Error("The cell is not shown");
	return { x: box.x + box.width / 2, y: box.y + box.height };
}

async function dragAlong(page: Page, tool: FrameLocator): Promise<void> {
	const [from, to] = [await bottomOf(tool, 1, 1), await bottomOf(tool, 1, 3)];
	await page.mouse.move(from.x, from.y);
	await page.mouse.down();
	await page.mouse.move(to.x, to.y, { steps: 4 });
}

test("paints the side of the cells that the pointer is dragged along until Escape", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await choosePenColour(tool, "Red");
	await dragAlong(page, tool);
	await expect(lines(tool, 1, 3, RED)).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(lines(tool, 1, 3, RED)).toHaveCount(0);
	await page.mouse.up();
	await dragAlong(page, tool);
	await page.mouse.up();
	for (const column of [1, 2, 3]) await expect(lines(tool, 1, column, RED)).toHaveCount(1);
	await openTableMenu(tool);
	await expect(toggle(tool, "Border Painter")).toBeChecked();
	await toggle(tool, "View Gridlines").click();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("Escape");
	await openTableMenu(tool);
	await expect(toggle(tool, "Border Painter")).not.toBeChecked();
});

test("takes the look of a border into the pen with Border Sampler", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await openTableMenu(tool);
	await item(tool, "Pen Style").click();
	await expectAccessible(page);
	await choice(tool, "Dotted").click();
	const { x, y } = await bottomOf(tool, 1, 1);
	await page.mouse.click(x, y);
	await openTableMenu(tool);
	await item(tool, "Border Styles").click();
	await expectAccessible(page);
	await choice(tool, "Single solid line, 1/2 pt, Text 1").click();
	await openTableMenu(tool);
	await item(tool, "Border Styles").click();
	await item(tool, "Border Sampler").click();
	await page.mouse.click(x, y);
	await openTableMenu(tool);
	await item(tool, "Pen Style").click();
	await expect(choice(tool, "Dotted")).toBeChecked();
});

test("removes the borders and shows gridlines in their place", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await openTableMenu(tool);
	await item(tool, "Borders").click();
	await toggle(tool, "No Border").click();
	await expect(cell(tool, 1, 1).locator(".border-lines")).toHaveCount(0);
	await openTableMenu(tool);
	await toggle(tool, "View Gridlines").click();
	await expect(cell(tool, 1, 1).locator(".cell-view__gridlines")).toHaveCSS(
		"border-top-style",
		"dashed",
	);
	await expectAccessible(page);
	await openTableMenu(tool);
	await item(tool, "Borders").click();
	await item(tool, "Borders and Shading").click();
	const dialog = tool.getByRole("dialog", { name: "Borders and Shading" });
	await expect(dialog.getByRole("combobox", { name: "Apply to" })).toHaveValue("Cell");
});
