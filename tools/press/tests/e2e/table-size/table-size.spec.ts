import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const tableMenu = (tool: FrameLocator) => tool.getByRole("button", { name: "Table", exact: true });

/** Inserts a table of 2 columns and 2 rows, the cursor in its first cell. */
async function insertTable(tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "2x2 Table").click();
	await expect(pages(tool)).toBeFocused();
}

async function widthOf(tool: FrameLocator, row: number, column: number): Promise<number> {
	return (await cell(tool, row, column).boundingBox())?.width ?? 0;
}

async function openCellSize(tool: FrameLocator) {
	await tableMenu(tool).click();
	await item(tool, "Cell Size").click();
	const dialog = tool.getByRole("dialog", { name: "Cell Size" });
	return {
		dialog,
		height: dialog.getByRole("spinbutton", { name: "Table Row Height" }),
		width: dialog.getByRole("spinbutton", { name: "Table Column Width" }),
		accept: () => dialog.getByRole("button", { name: "OK" }).click(),
	};
}

async function chooseFit(tool: FrameLocator, name: string): Promise<void> {
	await tableMenu(tool).click();
	await item(tool, "AutoFit").click();
	await tool.getByRole("menuitemradio", { name, exact: true }).click();
}

async function expectFit(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await tableMenu(tool).click();
	await item(tool, "AutoFit").click();
	await expect(tool.getByRole("menuitemradio", { name, exact: true })).toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
}

test("sets the size of a cell in the dialog, which stays open on a problem", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const { dialog, height, width, accept } = await openCellSize(tool);
	await expect(height).toBeFocused();
	await expect(width).toHaveValue("7.96");
	await expectAccessible(page);
	await height.fill("70");
	await accept();
	await expect(dialog.getByRole("alert")).toHaveText(
		"The measurement must be between 0 cm and 55.87 cm.",
	);
	await height.fill("2");
	await width.fill("4");
	await accept();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	const again = await openCellSize(tool);
	await expect(again.height).toHaveValue("2");
	await expect(again.width).toHaveValue("4");
});

test("fits a table to its contents and the window, and shows which", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	await expectFit(page, tool, "Fixed Column Width");
	const whole = await widthOf(tool, 1, 1);
	await chooseFit(tool, "AutoFit Contents");
	await expect.poll(() => widthOf(tool, 1, 1)).toBeLessThan(whole / 2);
	await expectFit(page, tool, "AutoFit Contents");
	await chooseFit(tool, "AutoFit Window");
	await expect.poll(() => widthOf(tool, 1, 1)).toBeGreaterThan(whole - 2);
	await expectFit(page, tool, "AutoFit Window");
});

test("distributes columns from the menu and rows with a right-click", async ({ openTool }) => {
	const tool = await openTool("press");
	await insertTable(tool);
	const { height, width, accept } = await openCellSize(tool);
	await height.fill("3");
	await width.fill("3");
	await accept();
	await tableMenu(tool).click();
	await item(tool, "Distribute Columns").click();
	const difference = async () =>
		Math.abs((await widthOf(tool, 1, 1)) - (await widthOf(tool, 1, 2)));
	await expect.poll(difference).toBeLessThan(2);
	await cell(tool, 1, 1).click({ button: "right" });
	const menu = tool.getByRole("menu", { name: "Text", exact: true });
	await menu.getByRole("menuitem", { name: "Distribute Rows Evenly", exact: true }).click();
	const again = await openCellSize(tool);
	await expect(again.height).not.toHaveValue("3");
});
