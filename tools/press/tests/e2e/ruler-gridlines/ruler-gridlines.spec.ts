import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Grid and Guides", exact: true });
const ruler = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: `${name} ruler`, exact: true });
const marker = (tool: FrameLocator, name: string) =>
	tool.getByRole("slider", { name, exact: true });
const tick = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const number = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });

async function chooseView(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemcheckbox", { name, exact: true }).click();
}

async function openGrid(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Align", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Grid Settings", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Drags a marker from its end that no other marker covers. */
async function drag(page: Page, shown: Locator, by: { x: number; y: number }): Promise<void> {
	const box = await boxOf(shown);
	const [x, y] = [box.x + 3, box.y + 3];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + by.x / 2, y + by.y / 2);
	await page.mouse.move(x + by.x, y + by.y);
	await page.mouse.up();
}

test("sets the grid in its dialog, and that of new documents", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openGrid(tool);
	await expect(number(tool, "Horizontal spacing")).toHaveValue("0.32");
	await expect(number(tool, "Horizontal origin")).toBeDisabled();
	await expect(number(tool, "Vertical every")).toBeDisabled();
	await expectAccessible(page);

	await tick(tool, "Display alignment guides").uncheck();
	await expect(tick(tool, "Page guides")).toBeDisabled();
	await tick(tool, "Use margins").uncheck();
	await expect(number(tool, "Horizontal origin")).toHaveValue("2.54");
	await number(tool, "Vertical spacing").fill("900");
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool).getByRole("alert")).toContainText("Vertical spacing");
	await number(tool, "Vertical spacing").fill("1");
	await tick(tool, "Display gridlines on screen").check();
	await dialog(tool).getByRole("button", { name: "Set As Default", exact: true }).click();
	const question = tool.getByRole("dialog", { name: "Set As Default", exact: true });
	await expect(question).toContainText("default settings for grid and guides?");
	await question.getByRole("button", { name: "Yes", exact: true }).click();
	await expect(dialog(tool)).toBeHidden();

	await tool.getByRole("button", { name: "View", exact: true }).click();
	const gridlines = tool.getByRole("menuitemcheckbox", { name: "Gridlines", exact: true });
	await expect(gridlines).toBeChecked();
	await gridlines.click();
	await openGrid(tool);
	await expect(number(tool, "Vertical spacing")).toHaveValue("1");
	await expect(tick(tool, "Display gridlines on screen")).not.toBeChecked();
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});

test("the rulers' markers drag the margins and a table's borders", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await chooseView(tool, "Ruler");
	await expect(ruler(tool, "Horizontal")).toBeVisible();
	await expect(ruler(tool, "Vertical")).toBeVisible();
	const sheet = tool.locator("[data-page='0']").first();
	const drawn = await boxOf(ruler(tool, "Vertical").locator("> *"));
	expect(Math.abs(drawn.y - (await boxOf(sheet)).y)).toBeLessThan(1);

	const before = await boxOf(marker(tool, "Left Margin"));
	await drag(page, marker(tool, "Left Margin"), { x: 38, y: 0 });
	await expect
		.poll(async () => Math.round((await boxOf(marker(tool, "Left Margin"))).x - before.x))
		.toBe(38);
	const top = await boxOf(marker(tool, "Top Margin"));
	await marker(tool, "Top Margin").press("ArrowDown");
	await expect
		.poll(async () => Math.round((await boxOf(marker(tool, "Top Margin"))).y - top.y))
		.toBe(9);

	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Table", exact: true }).click();
	await tool.getByRole("menuitem", { name: "3x2 Table", exact: true }).click();
	const cell = tool.getByRole("textbox", { name: "Row 1, column 1", exact: true });
	const { width, height } = await boxOf(cell);
	await drag(page, marker(tool, "Right border of column 1"), { x: 38, y: 0 });
	await expect.poll(async () => (await boxOf(cell)).width - width).toBeGreaterThan(30);
	await drag(page, marker(tool, "Bottom border of row 1"), { x: 0, y: 38 });
	await expect.poll(async () => (await boxOf(cell)).height - height).toBeGreaterThan(30);

	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemradio", { name: "Outline", exact: true }).click();
	await expect(ruler(tool, "Horizontal")).toHaveCount(0);
	await expect(ruler(tool, "Vertical")).toHaveCount(0);
});
