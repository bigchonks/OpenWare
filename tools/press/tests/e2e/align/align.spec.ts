import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const rectangle = (tool: FrameLocator, number: number) =>
	tool.getByRole("group", { name: `Rectangle ${number}`, exact: true });

async function boxOf(shown: Locator) {
	const box = await shown.boundingBox();
	if (box === null) throw new Error("It is not shown");
	return box;
}

/** Draws a square with sides of 72 pt on the first page, its corner at a place on that in CSS pixels. */
async function drawSquare(page: Page, tool: FrameLocator, x: number, y: number): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await boxOf(tool.locator("[data-page='0']"));
	await page.mouse.click(corner.x + x, corner.y + y);
}

async function openAlign(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Arrange", exact: true }).click();
	await tool
		.getByRole("menu", { name: "Arrange" })
		.getByRole("menuitem", { name: "Align" })
		.click();
}

async function align(tool: FrameLocator, name: string): Promise<void> {
	await openAlign(tool);
	await item(tool, name).click();
}

test("lines objects up from the Arrange menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openAlign(tool);
	await expect(item(tool, "Align Left")).toBeDisabled();
	await expect(choice(tool, "Align to Margin")).toBeChecked();
	await expect(choice(tool, "Align Selected Objects")).toBeDisabled();
	await choice(tool, "Align to Margin").click();
	await drawSquare(page, tool, 170, 190);
	await expect(rectangle(tool, 1)).toBeVisible();
	await drawSquare(page, tool, 310, 230);
	await expect(rectangle(tool, 2)).toBeVisible();
	await rectangle(tool, 1).click({ modifiers: ["Shift"] });
	await openAlign(tool);
	await expectAccessible(page);
	await choice(tool, "Align Selected Objects").click();
	await openAlign(tool);
	await expect(choice(tool, "Align Selected Objects")).toBeChecked();
	await expect(item(tool, "Distribute Horizontally")).toBeDisabled();
	await item(tool, "Align Top").click();
	const [first, second] = [await boxOf(rectangle(tool, 1)), await boxOf(rectangle(tool, 2))];
	expect(second.y).toBeCloseTo(first.y, 0);
	expect(second.x).toBeGreaterThan(first.x + 100);
	await openAlign(tool);
	await choice(tool, "Align to Page").click();
	await align(tool, "Distribute Horizontally");
	const sheet = await boxOf(tool.locator("[data-page='0']"));
	expect((await boxOf(rectangle(tool, 1))).x).toBeCloseTo(sheet.x, -1);
	const last = await boxOf(rectangle(tool, 2));
	expect(last.x + last.width).toBeCloseTo(sheet.x + sheet.width, -1);
});
