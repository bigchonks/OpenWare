import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const altText = (tool: FrameLocator) =>
	tool.getByRole("menuitemcheckbox", { name: "Alt Text", exact: true });
const rectangle = (tool: FrameLocator, number: number) =>
	tool.getByRole("group", { name: `Rectangle ${number}`, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Alt Text", exact: true });
const description = (tool: FrameLocator) =>
	pane(tool).getByRole("textbox", { name: "Description" });
const decorative = (tool: FrameLocator) =>
	pane(tool).getByRole("checkbox", { name: "Mark as decorative" });

/** Draws a square on the first page, its corner at a place on that in CSS pixels. */
async function drawSquare(page: Page, tool: FrameLocator, x: number, y: number): Promise<void> {
	await button(tool, "Insert").click();
	await item(tool, "Shapes").click();
	await item(tool, "Rectangles").click();
	await item(tool, "Rectangle").click();
	const corner = await tool.locator("[data-page='0']").boundingBox();
	await page.mouse.click((corner?.x ?? 0) + x, (corner?.y ?? 0) + y);
}

test("describes the selected object in the pane, which follows the selection", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await drawSquare(page, tool, 150, 190);
	await expect(rectangle(tool, 1)).toBeVisible();
	await drawSquare(page, tool, 320, 190);
	await expect(rectangle(tool, 2)).toBeVisible();

	await button(tool, "Arrange").click();
	await expect(tool.getByRole("menu", { name: "Arrange" }).locator("> *").last()).toContainText(
		"Alt Text",
	);
	await altText(tool).click();
	await expect(description(tool)).toBeFocused();
	await page.keyboard.type("A blue square");
	await expect(description(tool)).toHaveValue("A blue square");
	await expectAccessible(page);

	await rectangle(tool, 1).click();
	await expect(description(tool)).toHaveValue("");
	await rectangle(tool, 2).click();
	await expect(description(tool)).toHaveValue("A blue square");
	await decorative(tool).check();
	await expect(description(tool)).toBeDisabled();
	await expect(description(tool)).toHaveValue("A blue square");
	await decorative(tool).uncheck();
	await expect(description(tool)).toBeEnabled();

	await rectangle(tool, 1).click({ modifiers: ["Shift"] });
	await expect(pane(tool)).toContainText("Select one object to describe it");
	await expect(description(tool)).toBeDisabled();
	await expect(decorative(tool)).toBeDisabled();
	await expectAccessible(page);

	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("opens the pane from an object's right-click menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await drawSquare(page, tool, 150, 190);
	await rectangle(tool, 1).click({ button: "right" });
	await expect(altText(tool)).toHaveAttribute("aria-checked", "false");
	await altText(tool).click();
	await expect(description(tool)).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(pages(tool)).toBeFocused();
	await button(tool, "Arrange").click();
	await expect(altText(tool)).toHaveAttribute("aria-checked", "true");
	await altText(tool).click();
	await expect(pane(tool)).toBeHidden();
});
