import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const pane = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Format Background", exact: true });
const radio = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("radio", { name, exact: true });
const field = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("spinbutton", { name, exact: true });
const inPane = (tool: FrameLocator, name: string) =>
	pane(tool).getByRole("button", { name, exact: true });
const page = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Slide editor" }).locator(".slide-view__page");
/** What draws a background that is more than a colour. */
const paint = (tool: FrameLocator) => page(tool).locator("> .background-paint");

async function openPane(tool: FrameLocator): Promise<void> {
	await button(tool, "Design").click();
	await item(tool, "Format Background").click();
	await expect(radio(tool, "Solid fill")).toBeFocused();
}

test("fills the background with a colour and resets it", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openPane(tool);
	await expect(radio(tool, "Solid fill")).toBeChecked();
	await expect(field(tool, "Transparency")).toHaveValue("0");
	await expect(inPane(tool, "Reset Background")).toBeDisabled();
	await inPane(tool, "Colour").click();
	await item(tool, "Dark Red").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(192, 0, 0)");
	await field(tool, "Transparency").fill("50");
	await field(tool, "Transparency").press("Enter");
	await expect(page(tool)).toHaveCSS("background-color", "rgba(192, 0, 0, 0.5)");
	await expectAccessible(window);
	await inPane(tool, "Reset Background").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(255, 255, 255)");
	await expect(inPane(tool, "Reset Background")).toBeDisabled();
});

test("fills the background with a gradient and a pattern", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openPane(tool);
	await radio(tool, "Gradient fill").check();
	await expect(paint(tool).locator("linearGradient stop")).toHaveCount(4);
	await field(tool, "Angle").fill("45");
	await field(tool, "Angle").press("Enter");
	await inPane(tool, "Add gradient stop").click();
	await expect(paint(tool).locator("linearGradient stop")).toHaveCount(5);
	await pane(tool).getByRole("combobox", { name: "Type" }).selectOption("Radial");
	await expect(paint(tool).locator("radialGradient")).toHaveCount(1);
	await expectAccessible(window);

	await radio(tool, "Pattern fill").check();
	await inPane(tool, "Plaid").click();
	await expect(paint(tool).locator("pattern")).toHaveCount(1);
	await expectAccessible(window);
});

test("fills the background with a texture and a picture", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openPane(tool);
	await radio(tool, "Picture or texture fill").check();
	const tiled = pane(tool).getByRole("checkbox", { name: "Tile picture as texture" });
	await expect(tiled).toBeChecked();
	await expect(paint(tool).locator("pattern image")).toHaveCount(1);
	const chooser = window.waitForEvent("filechooser");
	await inPane(tool, "Insert").click();
	await (await chooser).setFiles(fixtureFile("slides", "photo.png"));
	await expect(tiled).not.toBeChecked();
	await expect(paint(tool).locator("> image")).toHaveAttribute("href", /^blob:/);
	await expectAccessible(window);
});

test("opens from the menu of an empty part of the slide", async ({ openTool }) => {
	const tool = await openTool("slides");
	await tool
		.getByRole("region", { name: "Slide editor" })
		.click({ button: "right", position: { x: 5, y: 5 } });
	await item(tool, "Format Background").click();
	await expect(radio(tool, "Solid fill")).toBeChecked();
	await inPane(tool, "Close").click();
	await expect(pane(tool)).toHaveCount(0);
});

test("fills a layout's background in Slide Master view", async ({ openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "View").click();
	await tool.getByRole("menuitemradio", { name: "Slide Master" }).click();
	await button(tool, "Slide Master").click();
	await item(tool, "Format Background").click();
	await inPane(tool, "Colour").click();
	await item(tool, "Dark Red").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(192, 0, 0)");
	await button(tool, "Slide Master").click();
	await item(tool, "Close Master View").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(192, 0, 0)");
	await expect(inPane(tool, "Reset Background")).toBeDisabled();
});
