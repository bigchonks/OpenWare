import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const style = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });
const outline = (tool: FrameLocator, name: string) => object(tool, name).locator("svg > path");

/** Opens deck.pptx on its third slide, which holds Box and Circle. */
async function openNumbers(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

test("gives a shape a style from the gallery", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openNumbers(page, tool);
	await button(tool, "Format").click();
	await expect(item(tool, "Shape Styles")).toBeDisabled();
	await page.keyboard.press("Escape");

	await object(tool, "Box").click({ position: { x: 5, y: 5 } });
	await button(tool, "Format").click();
	await item(tool, "Shape Styles").click();
	await expect(tool.getByRole("menu", { name: "Shape Styles" })).toBeInViewport({ ratio: 1 });
	await expect(tool.getByRole("group", { name: "Presets" })).toBeVisible();
	await expectAccessible(page);
	await style(tool, "Coloured Outline - Accent 2").click();
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(255, 255, 255)");
	await expect(outline(tool, "Box")).toHaveCSS("stroke", "rgb(234, 88, 12)");

	await button(tool, "Format").click();
	await item(tool, "Shape Styles").focus();
	await page.keyboard.press("ArrowRight");
	await expect(style(tool, "Coloured Outline - Accent 2")).toBeChecked();
	await expect(style(tool, "Coloured Outline - Dark 1")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Enter");
	await expect(outline(tool, "Box")).toHaveCSS("fill", "rgb(37, 99, 235)");
});
