import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const page = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Slide editor" }).locator(".slide-view__page");

async function openDeck(window: Page, tool: FrameLocator): Promise<void> {
	const chooser = window.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Numbers", exact: true }).click();
}

/** Opens a submenu of the Design menu. */
async function openDesign(tool: FrameLocator, submenu: string): Promise<void> {
	await button(tool, "Design").click();
	await item(tool, submenu).click();
}

test("gives the theme colours, fonts and effects from the Design menu", async ({
	page: window,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await openDesign(tool, "Colours");
	await expect(tool.getByRole("menuitemradio")).toHaveCount(13);
	await expect(choice(tool, "Openware")).toHaveAttribute("aria-checked", "true");
	await expectAccessible(window);
	await choice(tool, "Slate").click();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(248, 250, 252)");

	await openDesign(tool, "Fonts");
	await expect(tool.getByRole("menuitemradio")).toHaveCount(12);
	await choice(tool, "Ember").click();
	await openDesign(tool, "Fonts");
	await expect(choice(tool, "Ember")).toHaveAttribute("aria-checked", "true");
	await window.keyboard.press("Escape");
	await window.keyboard.press("Escape");

	await openDesign(tool, "Effects");
	await expect(tool.getByRole("menuitemradio")).toHaveCount(6);
	await choice(tool, "Raised").click();
	await openDesign(tool, "Effects");
	await expect(choice(tool, "Raised")).toHaveAttribute("aria-checked", "true");
});

test("makes a colour scheme in Create New Theme Colours", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await openDesign(tool, "Colours");
	await item(tool, "Customise Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Create New Theme Colours" });
	const name = dialog.getByRole("textbox", { name: "Name", exact: true });
	await expect(name).toHaveValue("Custom 1");
	await expectAccessible(window);
	await dialog.getByRole("button", { name: "Text/Background - Light 1", exact: true }).click();
	await choice(tool, "Yellow").or(item(tool, "Yellow")).click();
	const swatch = dialog.locator(".colour-choice__swatch").nth(1);
	await expect(swatch).toHaveCSS("background-color", "rgb(255, 255, 0)");
	await dialog.getByRole("button", { name: "Reset", exact: true }).click();
	await expect(swatch).toHaveCSS("background-color", "rgb(255, 255, 255)");
	await dialog.getByRole("button", { name: "Text/Background - Light 1", exact: true }).click();
	await choice(tool, "Yellow").or(item(tool, "Yellow")).click();
	await name.fill("");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await expect(dialog.getByRole("alert")).toContainText("Type a name");
	await name.fill("Sunny");
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(page(tool)).toHaveCSS("background-color", "rgb(255, 255, 0)");
	await openDesign(tool, "Colours");
	await expect(choice(tool, "Sunny")).toHaveAttribute("aria-checked", "true");
});

test("makes a font scheme in Create New Theme Fonts", async ({ page: window, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(window, tool);
	await openDesign(tool, "Fonts");
	await item(tool, "Customise Fonts").click();
	const dialog = tool.getByRole("dialog", { name: "Create New Theme Fonts" });
	const heading = dialog.getByRole("combobox", { name: "Heading font" });
	await expect(heading).toHaveValue("Inter");
	await expectAccessible(window);
	await heading.selectOption("Roboto Mono");
	await dialog.getByRole("combobox", { name: "Body font" }).selectOption("Lato");
	await dialog.getByRole("textbox", { name: "Name" }).fill("Mono");
	await dialog.getByRole("textbox", { name: "Name" }).press("Enter");
	await expect(dialog).toBeHidden();
	await openDesign(tool, "Fonts");
	await expect(choice(tool, "Mono")).toHaveAttribute("aria-checked", "true");
});
