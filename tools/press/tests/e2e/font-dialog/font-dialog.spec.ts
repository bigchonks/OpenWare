import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const word = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Font", exact: true });
const list = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const tick = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const number = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });

async function typeAndSelect(page: Page, tool: FrameLocator, text: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type(text);
	await word(tool, text).dblclick();
}

async function openFromMenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Font").click();
	await expect(dialog(tool)).toBeVisible();
}

test("formats text with both tabs of the dialog as one step of Undo", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	await openFromMenu(tool);
	await expect(list(tool, "Font")).toHaveValue("+Body");
	await expect(list(tool, "Size")).toHaveValue("12");
	await expect(button(tool, "Underline Colour")).toBeDisabled();
	await expect(dialog(tool).getByRole("img", { name: "Preview" })).toBeVisible();
	await expectAccessible(page);
	await list(tool, "Font").fill("Lato");
	await list(tool, "Font style").selectOption("Bold");
	await list(tool, "Size").fill("30.5");
	await list(tool, "Underline style").selectOption("Wave");
	await button(tool, "Underline Colour").click();
	await item(tool, "Accent 2").click();
	await tick(tool, "Small caps").check();
	await tick(tool, "All caps").check();
	await expect(tick(tool, "Small caps")).not.toBeChecked();

	await dialog(tool).getByRole("tab", { name: "Advanced" }).click();
	await expect(number(tool, "By").first()).toBeDisabled();
	await list(tool, "Spacing").selectOption("Expanded");
	await expect(number(tool, "By").first()).toHaveValue("1");
	await list(tool, "Position").selectOption("Raised");
	await expect(number(tool, "By").last()).toHaveValue("3");
	await tick(tool, "Kerning for fonts").check();
	await expect(number(tool, "Points and above")).toHaveValue("1");
	await list(tool, "Scale").fill("150");
	await list(tool, "Number forms").selectOption("Old-style");
	await list(tool, "Stylistic sets").selectOption("3");
	await expectAccessible(page);
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(word(tool, "PLAN")).toHaveCSS("font-weight", "700");
	await expect(tool.getByRole("combobox", { name: "Font Size" })).toHaveValue("30.5");
	await expect(button(tool, "Underline")).toHaveAttribute("aria-pressed", "true");

	await page.keyboard.press("ControlOrMeta+d");
	await expect(list(tool, "Font")).toHaveValue("Lato");
	await dialog(tool).getByRole("tab", { name: "Advanced" }).click();
	await expect(list(tool, "Scale")).toHaveValue("150%");
	await dialog(tool).getByRole("button", { name: "Cancel" }).click();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(word(tool, "Plan")).toHaveCSS("font-weight", "400");
});

test("chooses from its lists with the keyboard and stays open on a problem", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	await page.keyboard.press("ControlOrMeta+Shift+f");
	const size = list(tool, "Size");
	await size.focus();
	await page.keyboard.press("ArrowDown");
	await expect(size).toHaveValue("14");
	await page.keyboard.press("Escape");
	await expect(size).toHaveAttribute("aria-expanded", "false");
	await expect(dialog(tool)).toBeVisible();
	await size.fill("2000");
	await page.keyboard.press("Enter");
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"The number must be between 1 and 1638.",
	);
	await expect(size).toHaveValue("2000");
	await size.click();
	await tool.getByRole("option", { name: "28", exact: true }).click();
	await expect(size).toHaveValue("28");
	await page.keyboard.press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await expect(tool.getByRole("combobox", { name: "Font Size" })).toHaveValue("28");
});

test("sets the default font of the document", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await openFromMenu(tool);
	await list(tool, "Size").fill("20");
	await button(tool, "Set As Default").click();
	const asking = tool.getByRole("dialog", { name: "Set Default Font" });
	await expect(asking.getByText("Do you want to set the default font for:")).toBeVisible();
	await expect(asking.getByRole("radio", { name: "This document only" })).toBeChecked();
	await expect(asking.getByRole("radio", { name: "All new documents" })).toBeVisible();
	await expectAccessible(page);
	await asking.getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();
	await expect(tool.getByRole("combobox", { name: "Font Size" })).toHaveValue("20");
});

test("underlines text in the ways of the Underline Style menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	const choose = tool.getByRole("button", { name: "Choose Underline Style" });
	await choose.click();
	await expectAccessible(page);
	await tool.getByRole("menuitemradio", { name: "Dot Dash", exact: true }).click();
	await expect(button(tool, "Underline")).toHaveAttribute("aria-pressed", "true");
	await choose.click();
	await expect(tool.getByRole("menuitemradio", { name: "Dot Dash", exact: true })).toBeChecked();
	await item(tool, "Underline Colour").click();
	await item(tool, "Accent 1").click();
	await choose.click();
	await item(tool, "More Underlines").click();
	await expect(list(tool, "Underline style")).toHaveValue("Dot dash");
	await expect(button(tool, "Underline Colour")).toHaveAccessibleDescription("Accent 1");
});

test("switches effects with the Text menu and the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	const effect = (name: string) => tool.getByRole("menuitemcheckbox", { name, exact: true });
	const openText = async () => {
		await button(tool, "Format").click();
		await item(tool, "Text").click();
	};
	await openText();
	await effect("Double Strikethrough").click();
	await page.keyboard.press("ControlOrMeta+Shift+k");
	await openText();
	await expect(effect("Double Strikethrough")).toBeChecked();
	await expect(effect("Small Caps")).toBeChecked();
	await effect("All Caps").click();
	await openText();
	await expect(effect("Small Caps")).not.toBeChecked();
	await expect(effect("Hidden")).not.toBeChecked();
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await pages(tool).focus();
	await page.keyboard.press("ControlOrMeta+Shift+d");
	await expect(button(tool, "Underline")).toHaveAttribute("aria-pressed", "true");
});
