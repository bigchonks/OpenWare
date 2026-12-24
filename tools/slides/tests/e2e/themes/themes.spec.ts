import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const slide = (tool: FrameLocator, name: string) => tool.getByRole("option", { name, exact: true });
/** The page that the slide editor shows, which has the slide's background. */
const page = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Slide editor" }).locator(".slide-view__page");

async function openDeck(window: Page, tool: FrameLocator): Promise<void> {
	const chooser = window.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await slide(tool, "Numbers").click();
}

/** Opens a submenu of the Design menu. */
async function openDesign(tool: FrameLocator, submenu: "Themes" | "Variants"): Promise<void> {
	await button(tool, "Design").click();
	await item(tool, submenu).click();
}

test("gives every slide a theme and a variant from the Design menu", async ({
	page: window,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await openDesign(tool, "Themes");
	await expect(tool.getByRole("menuitemradio")).toHaveCount(12);
	await expect(choice(tool, "Openware")).toHaveAttribute("aria-checked", "true");
	await choice(tool, "Night").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(11, 17, 32)");

	await openDesign(tool, "Themes");
	await expect(choice(tool, "Night")).toHaveAttribute("aria-checked", "true");
	await window.keyboard.press("Escape");
	await window.keyboard.press("Escape");
	await openDesign(tool, "Variants");
	await expect(choice(tool, "Variant 1")).toHaveAttribute("aria-checked", "true");
	await choice(tool, "Variant 2").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(248, 250, 252)");
});

test("gives the selected slides a theme by a right-click on it", async ({
	page: window,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await openDesign(tool, "Themes");
	await choice(tool, "Ember").click({ button: "right" });
	await expect(item(tool, "Apply to All Slides")).toBeFocused();
	await window.keyboard.press("Escape");
	await expect(choice(tool, "Ember")).toBeFocused();
	await choice(tool, "Ember").click({ button: "right" });
	await item(tool, "Apply to Selected Slides").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(255, 251, 245)");
	await slide(tool, "Agenda").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(255, 255, 255)");
});

test("has no themes in Notes Page view", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await button(tool, "View").click();
	await choice(tool, "Notes Page").click();
	await button(tool, "Design").click();
	await expect(item(tool, "Themes")).toBeDisabled();
	await expect(item(tool, "Variants")).toBeDisabled();
});
