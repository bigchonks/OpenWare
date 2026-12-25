import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const rectangles = (tool: FrameLocator) => tool.getByRole("group", { name: /^Rectangle \d$/ });

/** Draws a square with sides of 72 pt on the first page, its corner at a place on that in CSS pixels. */
async function drawSquare(page: Page, tool: FrameLocator, x: number, y: number): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + x, (corner?.y ?? 0) + y);
}

async function drawTwo(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await drawSquare(page, tool, 170, 190);
	await expect(rectangles(tool)).toHaveCount(1);
	await drawSquare(page, tool, 210, 230);
	await expect(rectangles(tool)).toHaveCount(2);
}

/** The names of the squares from back to front. */
function order(tool: FrameLocator): Promise<(string | null)[]> {
	return rectangles(tool).evaluateAll((shapes) =>
		shapes.map((shape) => shape.getAttribute("aria-label")),
	);
}

/** Chooses an item of a submenu of the Arrange menu. */
async function choose(tool: FrameLocator, submenu: string, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await item(tool, submenu).click();
	await tool
		.getByRole("menu", { name: submenu, exact: true })
		.getByRole("menuitem", { name, exact: true })
		.click();
}

test("changes the drawing order from the Arrange menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await expect(item(tool, "Bring Forward")).toBeDisabled();
	await expect(item(tool, "Send Backward")).toBeDisabled();
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await drawTwo(page, tool);
	expect(await order(tool)).toEqual(["Rectangle 1", "Rectangle 2"]);
	await choose(tool, "Send Backward", "Send Backward");
	expect(await order(tool)).toEqual(["Rectangle 2", "Rectangle 1"]);
	await choose(tool, "Bring Forward", "Bring Forward");
	expect(await order(tool)).toEqual(["Rectangle 1", "Rectangle 2"]);
	await choose(tool, "Send Backward", "Send to Back");
	expect(await order(tool)).toEqual(["Rectangle 2", "Rectangle 1"]);
	await choose(tool, "Bring Forward", "Bring to Front");
	expect(await order(tool)).toEqual(["Rectangle 1", "Rectangle 2"]);
	await choose(tool, "Send Backward", "Send Behind Text");
	expect(await order(tool)).toEqual(["Rectangle 2", "Rectangle 1"]);
	await choose(tool, "Bring Forward", "Bring in Front of Text");
	expect(await order(tool)).toEqual(["Rectangle 1", "Rectangle 2"]);
});

test("changes the drawing order from the right-click menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawTwo(page, tool);
	await rectangles(tool).last().click({ button: "right" });
	await item(tool, "Order").click();
	await expectAccessible(page);
	await item(tool, "Send to Back").click();
	expect(await order(tool)).toEqual(["Rectangle 2", "Rectangle 1"]);
});
