import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const object = (tool: FrameLocator, name: string) => tool.getByRole("group", { name, exact: true });

/** Opens a category of the Shapes submenu of the Insert menu. */
async function openShapes(tool: FrameLocator, category: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, category).click();
}

/** Drags over the first page, from and to points in pixels from its corner. */
async function drag(
	page: Page,
	tool: FrameLocator,
	from: [number, number],
	to: [number, number],
): Promise<void> {
	const corner = await tool.locator("[data-page='0']").boundingBox();
	const [left, top] = [corner?.x ?? 0, corner?.y ?? 0];
	await page.mouse.move(left + from[0], top + from[1]);
	await page.mouse.down();
	await page.mouse.move(left + to[0], top + to[1], { steps: 4 });
	await page.mouse.up();
}

test("draws a rectangle by dragging and offers the Shape menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openShapes(tool, "Rectangles");
	await expectAccessible(page);
	await item(tool, "Rectangle").click();
	await drag(page, tool, [150, 150], [300, 250]);
	const box = await object(tool, "Rectangle 1").boundingBox();
	expect(box?.width).toBeCloseTo(150, 0);
	expect(box?.height).toBeCloseTo(100, 0);
	await expect(tool.locator(".shape-drawing")).toHaveCount(0);
	await tool.getByRole("button", { name: "Shape", exact: true }).click();
	await expect(item(tool, "Format Shape")).toBeDisabled();
	await expectAccessible(page);
});

test("keeps a shape chosen in Lock Drawing Mode until Escape", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openShapes(tool, "Basic Shapes");
	await item(tool, "Oval").click({ button: "right" });
	await item(tool, "Lock Drawing Mode").click();
	await drag(page, tool, [150, 150], [200, 200]);
	await drag(page, tool, [250, 150], [300, 200]);
	await expect(object(tool, "Oval 2")).toBeVisible();
	await page.keyboard.press("Escape");
	await expect(tool.locator(".shape-drawing")).toHaveCount(0);
	await openShapes(tool, "Recently Used Shapes");
	await expect(item(tool, "Oval")).toBeFocused();
});

test("chooses a shape with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openShapes(tool, "Basic Shapes");
	await expect(item(tool, "Text Box")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await expect(item(tool, "Heptagon")).toBeFocused();
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("Enter");
	await expect(tool.locator(".shape-drawing")).toHaveCount(1);
	await drag(page, tool, [150, 150], [150, 150]);
	await expect(object(tool, "Oval 1")).toBeVisible();
});
