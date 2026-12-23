import { expect, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const object = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true });

/** Drags over the slide from one place to another, each a share of the editor's width and height. */
async function drag(
	page: Page,
	tool: FrameLocator,
	from: readonly [number, number],
	to: readonly [number, number],
): Promise<void> {
	const bounds = await editor(tool).boundingBox();
	if (bounds === null) throw new Error("The slide editor is not shown");
	const place = ([x, y]: readonly [number, number]) =>
		[bounds.x + bounds.width * x, bounds.y + bounds.height * y] as const;
	await page.mouse.move(...place(from));
	await page.mouse.down();
	await page.mouse.move(...place(to), { steps: 4 });
	await page.mouse.up();
}

test("draws a rectangle from the Insert menu", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await expect(tool.getByRole("menu", { name: "Rectangles", exact: true })).toBeInViewport({
		ratio: 1,
	});
	await item(tool, "Rectangle").click();
	await drag(page, tool, [0.3, 0.3], [0.5, 0.5]);
	await expect(object(tool, "Rectangle 3")).toBeVisible();
	const bounds = await object(tool, "Rectangle 3").boundingBox();
	const slide = await editor(tool).boundingBox();
	expect(bounds?.width).toBeCloseTo((slide?.width ?? 0) * 0.2, -1);
	await expect(editor(tool).locator(".shape-drawing")).toHaveCount(0);

	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Recently Used Shapes").click();
	await expect(item(tool, "Rectangle")).toBeVisible();
});

test("takes the choice of a shape back with Escape", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Shapes").click();
	await item(tool, "Basic Shapes").click();
	await item(tool, "Oval").click();
	await expect(editor(tool).locator(".shape-drawing")).toHaveCount(1);
	await page.keyboard.press("Escape");
	await expect(editor(tool).locator(".shape-drawing")).toHaveCount(0);
});

test("types in a text box drawn from the Drawing toolbar", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "Text Box").click();
	await drag(page, tool, [0.3, 0.15], [0.6, 0.25]);
	await page.keyboard.type("Hello");
	await expect(object(tool, "TextBox 3")).toContainText("Hello");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await expect(object(tool, "TextBox 3")).toContainText("Hello");
});
