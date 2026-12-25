import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const object = (tool: FrameLocator, name: string) => tool.getByRole("group", { name, exact: true });
const handled = (tool: FrameLocator) => tool.locator("[data-handle='right']");
const groupFrame = (tool: FrameLocator) => tool.locator(".selection-layer__group");

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Draws a shape of the Rectangles category with sides of 72 pt on the first page, its corner at a place on that in CSS pixels. */
async function drawShape(
	page: Page,
	tool: FrameLocator,
	[x, y]: readonly [x: number, y: number],
): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await boxOf(tool.locator("[data-page='0']"));
	await page.mouse.click(corner.x + x, corner.y + y);
}

/** Draws two squares beside each other and selects both. */
async function drawTwo(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await drawShape(page, tool, [170, 190]);
	await expect(object(tool, "Rectangle 1")).toBeVisible();
	await drawShape(page, tool, [330, 190]);
	await expect(object(tool, "Rectangle 2")).toBeVisible();
	await object(tool, "Rectangle 1").click({ modifiers: ["Shift"] });
	await expect(handled(tool)).toHaveCount(2);
}

/** Chooses an item of the Group submenu of the Arrange menu. */
async function choose(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await item(tool, "Group").click();
	await tool
		.getByRole("menu", { name: "Group" })
		.getByRole("menuitem", { name, exact: true })
		.click();
}

test("groups, ungroups and regroups shapes from the Arrange menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await expect(item(tool, "Group")).toBeDisabled();
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await drawTwo(page, tool);
	await choose(tool, "Group");
	await expect(object(tool, "Group 3")).toBeVisible();
	await expect(handled(tool)).toHaveCount(1);
	await expectAccessible(page);
	await choose(tool, "Ungroup");
	await expect(object(tool, "Group 3")).toHaveCount(0);
	await expect(handled(tool)).toHaveCount(2);
	await choose(tool, "Regroup");
	await expect(object(tool, "Group 3")).toBeVisible();
});

test("groups shapes from the right-click menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await drawTwo(page, tool);
	await object(tool, "Rectangle 2").click({ button: "right" });
	await item(tool, "Grouping").click();
	await expectAccessible(page);
	await item(tool, "Group").click();
	await expect(object(tool, "Group 3")).toBeVisible();
});

test("a second click selects the shape inside a group, which moves alone", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await drawTwo(page, tool);
	await choose(tool, "Group");
	await page.keyboard.press("Escape");
	await expect(handled(tool)).toHaveCount(0);
	await object(tool, "Rectangle 2").click();
	await expect(handled(tool)).toHaveAttribute("data-of", "Group 3");
	await expect(groupFrame(tool)).toHaveCount(0);
	await object(tool, "Rectangle 2").click();
	await expect(handled(tool)).toHaveAttribute("data-of", "Rectangle 2");
	await expect(groupFrame(tool)).toHaveCount(1);
	const [one, two] = [
		await boxOf(object(tool, "Rectangle 1")),
		await boxOf(object(tool, "Rectangle 2")),
	];
	const [x, y] = [two.x + two.width / 2, two.y + two.height / 2];
	await page.keyboard.down("Alt");
	await page.mouse.move(x, y);
	await page.mouse.down();
	await page.mouse.move(x + 50, y + 30, { steps: 4 });
	await page.mouse.up();
	await page.keyboard.up("Alt");
	await expect
		.poll(async () => (await boxOf(object(tool, "Rectangle 2"))).x)
		.toBeGreaterThan(two.x);
	const moved = await boxOf(object(tool, "Rectangle 2"));
	expect(moved.x - two.x).toBeCloseTo(50, 0);
	expect(moved.y - two.y).toBeCloseTo(30, 0);
	expect(await boxOf(object(tool, "Rectangle 1"))).toEqual(one);
	const group = await boxOf(object(tool, "Group 3"));
	expect(group.x + group.width).toBeCloseTo(moved.x + moved.width, 0);
	await object(tool, "Rectangle 1").click();
	await expect(handled(tool)).toHaveAttribute("data-of", "Rectangle 1");
	await expectAccessible(page);
});
