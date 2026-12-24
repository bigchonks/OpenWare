import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const selected = (tool: FrameLocator) => tool.locator(".selection-layer__text");

/** Inserts a table of 3 columns and 2 rows with a letter in each cell, from a to f. */
async function insertTable(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Table", exact: true }).click();
	await tool.getByRole("menuitem", { name: "3x2 Table", exact: true }).click();
	await expect(pages(tool)).toBeFocused();
	for (const letter of "abcde") {
		await page.keyboard.type(letter);
		await page.keyboard.press("Tab");
	}
	await page.keyboard.type("f");
	await expect(cell(tool, 2, 3)).toHaveText("f");
}

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

test("selects cells, rows and columns from the Table menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const choose = async (name: string) => {
		await tool.getByRole("button", { name: "Table", exact: true }).click();
		await tool.getByRole("menuitem", { name: "Select", exact: true }).click();
		await tool.getByRole("menuitem", { name, exact: true }).click();
	};
	await choose("Select Cell");
	await expect(selected(tool)).toHaveCount(1);
	await choose("Select Column");
	await expect(selected(tool)).toHaveCount(2);
	await expectAccessible(page);
	await choose("Select Table");
	await expect(selected(tool)).toHaveCount(6);
	await page.keyboard.press("Escape");
	await expect(selected(tool)).toHaveCount(0);
	await cell(tool, 2, 1).click();
	await choose("Select Row");
	await expect(selected(tool)).toHaveCount(3);
	await page.keyboard.press("Delete");
	await expect(cell(tool, 2, 1)).toHaveText("");
	await expect(cell(tool, 2, 3)).toHaveText("");
	await expect(cell(tool, 1, 1)).toHaveText("a");
});

test("selects cells by dragging, and rows and columns at the table's edges", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const first = await boxOf(cell(tool, 1, 1));
	const last = await boxOf(cell(tool, 2, 2));
	await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
	await page.mouse.down();
	await page.mouse.move(last.x + last.width / 2, last.y + last.height / 2, { steps: 4 });
	await page.mouse.up();
	await expect(selected(tool)).toHaveCount(4);

	await page.mouse.click(first.x - 40, last.y + last.height / 2);
	await expect(selected(tool)).toHaveCount(3);
	await page.mouse.click(last.x + last.width / 2, first.y - 3);
	await expect(selected(tool)).toHaveCount(2);
	await page.keyboard.type("x");
	await expect(cell(tool, 1, 2)).toHaveText("x");
	await expect(cell(tool, 2, 2)).toHaveText("");
});

test("moves and selects with the keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await page.keyboard.press("Alt+Home");
	await page.keyboard.type("1");
	await expect(cell(tool, 2, 1)).toHaveText("1d");
	await page.keyboard.press("Alt+Shift+PageUp");
	await expect(selected(tool)).toHaveCount(2);
	await page.keyboard.press("Shift+ArrowRight");
	await expect(selected(tool)).toHaveCount(4);
	await page.keyboard.press("Alt+Numpad5");
	await expect(selected(tool)).toHaveCount(6);
});

test("selects the table with its move handle", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const handle = tool.getByRole("button", { name: "Move table 1", exact: true });
	await expect(handle).toBeVisible();
	await page.keyboard.press("ControlOrMeta+End");
	const inside = await boxOf(cell(tool, 1, 1));
	await page.mouse.move(inside.x + inside.width / 2, inside.y + inside.height + 200);
	await expect(handle).toBeHidden();
	await page.mouse.move(inside.x + inside.width / 2, inside.y + inside.height / 2);
	await handle.click();
	await expect(selected(tool)).toHaveCount(6);
	await expect(pages(tool)).toBeFocused();
	await expectAccessible(page);
});
