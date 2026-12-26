import { expect, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string | RegExp) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const pane = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Format Table", exact: true });
const field = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });
const cell = (tool: FrameLocator, row: number, column: number) =>
	tool.getByRole("textbox", { name: `Row ${row}, column ${column}`, exact: true });

async function insertTable(tool: FrameLocator): Promise<void> {
	await button(tool, "Insert Table").click();
	await item(tool, "3x3 Table").click();
	await expect(cell(tool, 3, 3)).toBeVisible();
}

/** Opens a menu of the Table menu. */
async function openMenu(tool: FrameLocator, name: string): Promise<void> {
	await button(tool, "Table").click();
	await item(tool, name).click();
}

test("sizes cells and the table in the Format Table pane", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await cell(tool, 1, 1).click();
	await openMenu(tool, "Format Table");
	const height = field(tool, "Table Row Height");
	await expect(height).toBeFocused();
	await height.fill("2");
	await height.press("Enter");
	await expect(field(tool, "Height")).not.toHaveValue("");
	const whole = Number(await field(tool, "Height").inputValue());
	await height.fill("0");
	await height.press("Enter");
	await expect(height).not.toHaveValue("0");
	expect(Number(await field(tool, "Height").inputValue())).toBeLessThan(whole);

	const width = Number(await field(tool, "Width").inputValue());
	const before = Number(await field(tool, "Height").inputValue());
	await pane(tool).getByRole("checkbox", { name: "Lock Aspect Ratio" }).check();
	await field(tool, "Height").fill(String(before * 2));
	await field(tool, "Height").press("Enter");
	await expect
		.poll(async () => Number(await field(tool, "Width").inputValue()))
		.toBeCloseTo(width * 2, 0);
	await button(tool, "Table").click();
	await item(tool, "Distribute Rows").click();
	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toHaveCount(0);
});

test("sets margins, alignment and direction with the Table menu", async ({ openTool }) => {
	const tool = await openTool("slides");
	await insertTable(tool);
	await cell(tool, 1, 1).click();
	await openMenu(tool, "Align");
	await expect(choice(tool, "Align Left")).toBeChecked();
	await expect(choice(tool, "Align Top")).toBeChecked();
	await choice(tool, "Centre").click();
	await openMenu(tool, "Align");
	await expect(choice(tool, "Centre")).toBeChecked();
	await choice(tool, "Centre Vertically").click();
	await openMenu(tool, "Text Direction");
	await expect(choice(tool, "Horizontal")).toBeChecked();
	await choice(tool, "Rotate all text 90°").click();
	await openMenu(tool, "Cell Margins");
	await expect(choice(tool, /^Normal/)).toBeChecked();
	await choice(tool, /^None/).click();
	await openMenu(tool, "Cell Margins");
	await item(tool, "Custom Margins").click();
	await expect(field(tool, "Left Margin")).toBeFocused();
	await expect(field(tool, "Left Margin")).toHaveValue("0");
});
