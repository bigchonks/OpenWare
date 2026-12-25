import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const rectangle = (tool: FrameLocator) =>
	tool.getByRole("group", { name: "Rectangle 1", exact: true });
const handle = (tool: FrameLocator) => tool.locator("[data-rotates]");

/** Draws a square with sides of 72 pt on the first page and leaves it selected. */
async function drawSquare(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + 170, (corner?.y ?? 0) + 190);
	await expect(rectangle(tool)).toBeVisible();
}

async function openRotate(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await item(tool, "Rotate").click();
}

/** The angle that the square is drawn at, in degrees from 0 up to 360. */
async function angleOf(tool: FrameLocator): Promise<number> {
	const matrix = await rectangle(tool).evaluate((shape) => getComputedStyle(shape).transform);
	const [cosine = 1, sine = 0] = matrix.replace("matrix(", "").split(",").map(Number);
	return ((Math.atan2(sine, cosine) * 180) / Math.PI + 360) % 360;
}

/** The middle of the square, about which it turns. */
async function middleOf(tool: FrameLocator): Promise<{ x: number; y: number }> {
	const box = await rectangle(tool).boundingBox();
	if (box === null) throw new Error("The square is not shown");
	return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

test("turns and flips a shape from the Arrange menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await expect(item(tool, "Rotate")).toBeDisabled();
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await drawSquare(page, tool);
	await openRotate(tool);
	await expectAccessible(page);
	await item(tool, "Rotate Right 90°").click();
	expect(await angleOf(tool)).toBeCloseTo(90);
	await page.keyboard.press("Alt+ArrowLeft");
	expect(await angleOf(tool)).toBeCloseTo(75);
	await openRotate(tool);
	await item(tool, "Flip Horizontal").click();
	expect(await angleOf(tool)).toBeCloseTo(285);
	await openRotate(tool);
	await item(tool, "More Rotation Options").click();
	const layout = tool.getByRole("dialog", { name: "Layout" });
	await expect(layout.getByRole("spinbutton", { name: "Rotation" })).toHaveValue("285");
});

test("turns a shape by its handle, in steps with Shift", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawSquare(page, tool);
	const { x, y } = await middleOf(tool);
	await handle(tool).hover();
	await page.mouse.down();
	await page.mouse.move(x + 90, y, { steps: 4 });
	await expect(tool.locator(".object-handles__preview")).toHaveCount(1);
	await page.mouse.up();
	expect(await angleOf(tool)).toBeCloseTo(90, 0);
	await handle(tool).hover();
	await page.mouse.down();
	await page.keyboard.down("Shift");
	await page.mouse.move(x + 80, y + 70, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.up("Shift");
	expect(await angleOf(tool)).toBeCloseTo(135);
	const after = await middleOf(tool);
	expect(after.x).toBeCloseTo(x, 0);
	expect(after.y).toBeCloseTo(y, 0);
	await expectAccessible(page);
});
