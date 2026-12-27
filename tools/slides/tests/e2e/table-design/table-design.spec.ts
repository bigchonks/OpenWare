import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });
/** The box of a cell, which shows its fill. */
const box = (tool: FrameLocator, row: number, column: number) =>
	tool.locator(`[data-cell="${row} ${column}"]`);
const borders = (tool: FrameLocator, row: number, column: number) =>
	box(tool, row, column).locator(".table-view__borders");

/** Inserts a table and puts the cursor in its first cell. */
async function insertTable(tool: FrameLocator): Promise<void> {
	await button(tool, "Insert Table").click();
	await item(tool, "3x3 Table").click();
	await cell(tool, 1, 1).click();
}

/** Opens a menu of the Table menu, and those inside of it. */
async function openMenu(tool: FrameLocator, ...names: readonly string[]): Promise<void> {
	await button(tool, "Table").click();
	for (const name of names) await item(tool, name).click();
}

test("chooses a table style from the gallery and clears it", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await openMenu(tool, "Table Styles");
	await expect(choice(tool, "Medium Style 2 - Accent 1")).toBeChecked();
	await choice(tool, "Medium Style 4 - Accent 2").click();
	await expect(borders(tool, 2, 2)).toHaveCSS("border-left-style", "solid");
	await openMenu(tool, "Table Styles");
	await expect(choice(tool, "Medium Style 4 - Accent 2")).toBeChecked();
	await item(tool, "Clear Table").click();
	await expect(box(tool, 1, 1)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
	await expect(borders(tool, 2, 2)).toHaveCSS("border-left-style", "dashed");
	await openMenu(tool);
	await tool.getByRole("menuitemcheckbox", { name: "View Gridlines" }).click();
	await expect(borders(tool, 2, 2)).toHaveCSS("border-left-style", "none");
});

test("shades cells with colours, gradients and textures", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await openMenu(tool, "Shading");
	await item(tool, "Red").click();
	await expect(box(tool, 1, 1)).toHaveCSS("background-color", "rgb(255, 0, 0)");
	await openMenu(tool, "Shading", "Gradient", "Light Variations");
	await item(tool, "Linear Down").click();
	await expect(box(tool, 1, 1)).toHaveCSS("background-image", /linear-gradient/);
	await openMenu(tool, "Shading", "Texture");
	await item(tool, "Canvas").click();
	await expect(box(tool, 1, 1).locator("pattern")).toHaveCount(1);
	await openMenu(tool, "Shading");
	await item(tool, "No Fill").click();
	await expect(box(tool, 1, 1)).toHaveCSS("background-image", "none");
});

test("draws borders with the pen", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await openMenu(tool, "Pen Style");
	await expect(choice(tool, "Solid line")).toBeChecked();
	await choice(tool, "Dashed").click();
	await openMenu(tool, "Pen Weight");
	await expect(choice(tool, "1 pt")).toBeChecked();
	await choice(tool, "6 pt").click();
	await openMenu(tool, "Pen Colour");
	await item(tool, "Red").click();
	await openMenu(tool, "Borders");
	await item(tool, "Outside Borders").click();
	await expect(borders(tool, 1, 1)).toHaveCSS("border-top", "6px dashed rgb(255, 0, 0)");
	await expect(borders(tool, 1, 2)).toHaveCSS("border-left", "6px dashed rgb(255, 0, 0)");
	await openMenu(tool, "Borders");
	await item(tool, "Diagonal Down Border").click();
	await expect(box(tool, 1, 1).locator("line")).toHaveCount(1);
	await openMenu(tool, "Borders");
	await item(tool, "No Border").click();
	await expect(box(tool, 1, 1).locator("line")).toHaveCount(0);
});

test("gives a cell a bevel, and the table a shadow and a reflection", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await openMenu(tool, "Effects", "Cell Bevel");
	await expect(choice(tool, "No Bevel")).toBeChecked();
	await choice(tool, "Round").click();
	await expect(box(tool, 1, 1).locator("filter")).toHaveCount(1);
	await openMenu(tool, "Effects", "Shadow");
	await choice(tool, "Offset: Bottom").click();
	await openMenu(tool, "Effects", "Reflection");
	await choice(tool, "Tight Reflection: Touching").click();
	await openMenu(tool, "Effects", "Shadow");
	await expect(choice(tool, "Offset: Bottom")).toBeChecked();
});
