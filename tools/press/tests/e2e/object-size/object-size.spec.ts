import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const rectangle = (tool: FrameLocator) =>
	tool.getByRole("group", { name: "Rectangle 1", exact: true });
const layout = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Layout" });
const box = (tool: FrameLocator, name: string) => layout(tool).getByRole("spinbutton", { name });

/** Clicks the first page at a point in pixels from its corner. */
async function clickPage(page: Page, tool: FrameLocator, x: number, y: number): Promise<void> {
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + x, (corner?.y ?? 0) + y);
}

/** Draws a square with sides of 72 pt and leaves it selected. */
async function drawSquare(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	await clickPage(page, tool, 150, 150);
	await expect(rectangle(tool)).toBeVisible();
}

async function openLayout(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Shape", exact: true }).click();
	await item(tool, "Size and Position").click();
	await expect(layout(tool)).toBeVisible();
}

test("sizes and turns a shape from the Shape menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	const before = await rectangle(tool).boundingBox();
	await openLayout(tool);
	await expect(box(tool, "Absolute height")).toBeFocused();
	await expect(box(tool, "Absolute height")).toHaveValue("2.54");
	await expect(layout(tool).getByRole("button", { name: "Reset" })).toBeDisabled();
	await expectAccessible(page);
	await layout(tool).getByRole("checkbox", { name: "Lock aspect ratio" }).check();
	await box(tool, "Absolute width").fill("5.08");
	await expect(box(tool, "Absolute height")).toHaveValue("5.08");
	await expect(box(tool, "Scale height")).toHaveValue("200");
	await page.keyboard.press("Enter");
	await expect(layout(tool)).toBeHidden();
	const after = await rectangle(tool).boundingBox();
	expect((after?.width ?? 0) / (before?.width ?? 1)).toBeCloseTo(2, 1);
	expect(after?.x).toBeCloseTo(before?.x ?? 0, 0);
	await openLayout(tool);
	await box(tool, "Rotation").fill("-45");
	await layout(tool).getByRole("button", { name: "OK" }).click();
	await expect(rectangle(tool)).toHaveCSS("transform", /matrix\(0\.707/);
});

test("follows the page from the right-click menu, and stays open on a problem", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	await rectangle(tool).click({ button: "right" });
	await item(tool, "Size and Position").click();
	const width = layout(tool).getByRole("group", { name: "Width" });
	await width.getByRole("radio", { name: "Relative" }).check();
	await width.getByRole("combobox", { name: "Relative width to" }).selectOption("Margin");
	await box(tool, "Relative width").fill("5000");
	await layout(tool).getByRole("button", { name: "OK" }).click();
	await expect(layout(tool).getByRole("alert")).toHaveText(
		"The size must be between 0 pt and 1584 pt.",
	);
	await expect(box(tool, "Relative width")).toHaveValue("5000");
	await box(tool, "Relative width").fill("50");
	await layout(tool).getByRole("button", { name: "OK" }).click();
	await expect(layout(tool)).toBeHidden();
	await openLayout(tool);
	await expect(width.getByRole("radio", { name: "Relative" })).toBeChecked();
	await expect(box(tool, "Absolute width")).toHaveValue("7.96");
	await page.keyboard.press("Escape");
	await expect(layout(tool)).toBeHidden();
});
