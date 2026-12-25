import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const rectangle = (tool: FrameLocator) =>
	tool.getByRole("group", { name: "Rectangle 1", exact: true });
const handle = (tool: FrameLocator, name: string) => tool.locator(`[data-handle='${name}']`);

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Drags from the middle of what is shown, by some pixels. */
async function dragBy(page: Page, shown: Locator, across: number, down: number): Promise<void> {
	const { x, y, width, height } = await boxOf(shown);
	const [left, top] = [x + width / 2, y + height / 2];
	await page.mouse.move(left, top);
	await page.mouse.down();
	await page.mouse.move(left + across, top + down, { steps: 4 });
	await page.mouse.up();
}

/** Draws a square with sides of 72 pt on the first page and leaves it selected. */
async function drawSquare(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await boxOf(tool.locator("[data-page='0']"));
	await page.mouse.click(corner.x + 170, corner.y + 190);
	await expect(rectangle(tool)).toBeVisible();
}

test("moves a shape by dragging it, and resizes it by a handle", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	await expect(tool.locator("[data-handle]")).toHaveCount(8);
	const before = await boxOf(rectangle(tool));
	await page.keyboard.down("Alt");
	await dragBy(page, rectangle(tool), 60, 40);
	await page.keyboard.up("Alt");
	const moved = await boxOf(rectangle(tool));
	expect(moved.x - before.x).toBeCloseTo(60, 0);
	expect(moved.y - before.y).toBeCloseTo(40, 0);
	await dragBy(page, handle(tool, "bottom-right"), 50, 30);
	const resized = await boxOf(rectangle(tool));
	expect(resized.width - moved.width).toBeCloseTo(50, 0);
	expect(resized.height - moved.height).toBeCloseTo(30, 0);
	expect(resized.x).toBeCloseTo(moved.x, 0);
	await expectAccessible(page);
});

test("shows where a drag goes, and Escape leaves the shape", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	const before = await boxOf(rectangle(tool));
	const [x, y] = [before.x + before.width / 2, before.y + before.height / 2];
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 70, y + 50, { steps: 4 });
	await expect(tool.locator(".object-handles__preview")).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(tool.locator(".object-handles__preview")).toHaveCount(0);
	await page.mouse.up();
	expect(await boxOf(rectangle(tool))).toEqual(before);
	await expect(tool.locator("[data-handle]")).toHaveCount(8);
});

test("moves and resizes a shape with the arrow keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	const before = await boxOf(rectangle(tool));
	const step = before.width / 8;
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Shift+ArrowRight");
	const after = await boxOf(rectangle(tool));
	expect(after.x - before.x).toBeCloseTo(step, 0);
	expect(after.y - before.y).toBeCloseTo(step, 0);
	expect(after.width - before.width).toBeCloseTo(step, 0);
	await page.keyboard.press("ControlOrMeta+Shift+ArrowUp");
	const taller = await boxOf(rectangle(tool));
	expect(taller.height - after.height).toBeCloseTo(step / 9, 0);
});

test("copies a shape with Ctrl held", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	await page.keyboard.down("ControlOrMeta");
	await dragBy(page, rectangle(tool), 150, 90);
	await page.keyboard.up("ControlOrMeta");
	await expect(tool.getByRole("group", { name: "Rectangle 2", exact: true })).toBeVisible();
	await expect(rectangle(tool)).toBeVisible();
});
