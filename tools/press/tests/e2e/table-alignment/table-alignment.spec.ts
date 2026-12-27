import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

/** Inserts a table of 2 columns and 2 rows, and types in its first cell. */
async function insertTable(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Table").click();
	await item(tool, "2x2 Table").click();
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Quarter");
	await expect(cell(tool, 1, 1)).toContainText("Quarter");
}

/** Opens an item of the Table menu. */
async function openItem(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Table", exact: true }).click();
	await item(tool, name).click();
}

test("places the text of a cell from the menu, which checks the place", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	const text = cell(tool, 1, 1).getByText("Quarter");
	const before = await text.boundingBox();
	await openItem(tool, "Cell Alignment");
	await expect(choice(tool, "Align Top Left")).toBeChecked();
	await choice(tool, "Align Centre").click();
	await expect.poll(async () => (await text.boundingBox())?.x).toBeGreaterThan(before?.x ?? 0);
	await openItem(tool, "Cell Alignment");
	await expect(choice(tool, "Align Centre")).toBeChecked();
});

test("turns the text of a cell, which a click then puts the cursor in", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await openItem(tool, "Text Direction");
	await choice(tool, "Rotate all text 90°").click();
	const text = cell(tool, 1, 1).getByText("Quarter");
	const isUpright = async () => {
		const box = await text.boundingBox();
		return (box?.height ?? 0) > (box?.width ?? 0);
	};
	await expect.poll(isUpright).toBe(true);
	const [whole, line] = [await cell(tool, 1, 1).boundingBox(), await text.boundingBox()];
	expect(line?.y).toBeGreaterThanOrEqual((whole?.y ?? 0) - 1);
	await cell(tool, 2, 2).click();
	await text.click({ position: { x: 4, y: 2 } });
	await page.keyboard.type("X");
	await expect(cell(tool, 1, 1)).toContainText(/X/);
	await expect(cell(tool, 2, 2)).not.toContainText("X");
});

test("sets the margins and the spacing of a table's cells", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await openItem(tool, "Cell Margins");
	const dialog = tool.getByRole("dialog", { name: "Table Options" });
	const field = (name: string) => dialog.getByRole("spinbutton", { name, exact: true });
	await expect(field("Top")).toBeFocused();
	await expect(field("Top")).toHaveValue("0");
	await expect(field("Left")).toHaveValue("0.19");
	await expect(field("Spacing between cells")).toBeDisabled();
	await expectAccessible(page);
	await field("Top").fill("70");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toHaveText(
		"The measurement must be between 0 cm and 55.87 cm.",
	);
	await field("Top").fill("1");
	await dialog.getByRole("checkbox", { name: "Allow spacing between cells" }).check();
	await field("Spacing between cells").fill("0.5");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await openItem(tool, "Cell Margins");
	await expect(field("Top")).toHaveValue("1");
	await expect(field("Spacing between cells")).toHaveValue("0.5");
});

test("sets the margins of one cell apart from the table's", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await insertTable(page, tool);
	await openItem(tool, "Cell Options");
	const dialog = tool.getByRole("dialog", { name: "Cell Options" });
	const same = dialog.getByRole("checkbox", { name: "Same as the whole table" });
	const left = dialog.getByRole("spinbutton", { name: "Left", exact: true });
	await expect(same).toBeChecked();
	await expect(left).toBeDisabled();
	await expectAccessible(page);
	await same.uncheck();
	await left.fill("2");
	await dialog.getByRole("checkbox", { name: "Fit text" }).check();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await openItem(tool, "Cell Options");
	await expect(same).not.toBeChecked();
	await expect(left).toHaveValue("2");
	await expect(dialog.getByRole("checkbox", { name: "Fit text" })).toBeChecked();
});
