import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });

/** Opens a submenu of the Layout menu. */
async function openLayout(tool: FrameLocator, name: string): Promise<void> {
	await tool.getByRole("button", { name: "Layout", exact: true }).click();
	await tool.getByRole("menuitem", { name, exact: true }).click();
}

/** Whether an element is wider than it is high. */
async function isWide(element: Locator): Promise<boolean> {
	const box = await element.boundingBox();
	return box !== null && box.width > box.height;
}

test("sets the margins from the Layout menu, which checks the section's", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openLayout(tool, "Margins");
	await expect(tool.getByRole("menuitemradio")).toHaveCount(5);
	await expect(choice(tool, "Normal")).toBeChecked();
	await expect(choice(tool, "Mirrored")).toHaveAccessibleDescription(
		"Top 2.54, bottom 2.54, inside 3.18, outside 2.54 cm",
	);
	await expectAccessible(page);
	await choice(tool, "Narrow").click();
	await expect(pages(tool)).toBeFocused();
	await openLayout(tool, "Margins");
	await expect(choice(tool, "Narrow")).toBeChecked();
	await expect(choice(tool, "Normal")).not.toBeChecked();
});

test("opens the margins beside their item in the narrowest window", async ({ page, openTool }) => {
	await page.setViewportSize({ width: 1024, height: 768 });
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openLayout(tool, "Margins");
	await choice(tool, "Wide").click();
	await openLayout(tool, "Margins");
	await expect(choice(tool, "Wide")).toBeChecked();
});

test("turns the page and changes its paper", async ({ openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	const paper = tool.locator(".page-view").first();
	expect(await isWide(paper)).toBe(false);
	await openLayout(tool, "Orientation");
	await expect(choice(tool, "Portrait")).toBeChecked();
	await choice(tool, "Landscape").click();
	await expect.poll(() => isWide(paper)).toBe(true);
	await openLayout(tool, "Size");
	await expect(choice(tool, "A3")).toHaveAccessibleDescription("29.7 × 42 cm");
	await choice(tool, "A3").click();
	await openLayout(tool, "Size");
	await expect(choice(tool, "A3")).toBeChecked();
	expect(await isWide(paper)).toBe(true);
});

test("offers no page setup while viewing", async ({ openTool }) => {
	const tool = await openTool("press");
	await tool.getByRole("combobox", { name: "Mode" }).selectOption("Viewing");
	await tool.getByRole("button", { name: "Layout", exact: true }).click();
	for (const name of ["Margins", "Orientation", "Size"]) {
		await expect(tool.getByRole("menuitem", { name, exact: true })).toBeDisabled();
	}
});
