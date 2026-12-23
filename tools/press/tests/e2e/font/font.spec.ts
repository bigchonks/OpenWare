import { expect, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const word = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const box = (tool: FrameLocator, name: string) => tool.getByRole("combobox", { name, exact: true });

/** Types a word into the empty document and selects it. */
async function typeAndSelect(page: Page, tool: FrameLocator, text: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type(text);
	await word(tool, text).dblclick();
}

test("formats text from the toolbar and the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	await button(tool, "Bold").click();
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await expect(word(tool, "Plan")).toHaveCSS("font-weight", "700");
	await page.keyboard.press("ControlOrMeta+b");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "false");

	await page.keyboard.press("ControlOrMeta+Shift+Period");
	await expect(box(tool, "Font Size")).toHaveValue("14");
	await page.keyboard.press("ControlOrMeta+BracketLeft");
	await expect(box(tool, "Font Size")).toHaveValue("13");
	await page.keyboard.press("ControlOrMeta+Shift+Minus");
	await expect(button(tool, "Subscript")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+Shift+Equal");
	await expect(button(tool, "Superscript")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ControlOrMeta+Space");
	await expect(box(tool, "Font Size")).toHaveValue("12");
	await expect(pages(tool)).toBeFocused();
});

test("formats the word double-clicked, wherever in it the pointer is", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan for the year");
	await word(tool, "Plan for the year").dblclick();
	await button(tool, "Bold").click();
	await expect(word(tool, "the")).toHaveCSS("font-weight", "700");
	await expect(word(tool, "year")).toHaveCSS("font-weight", "400");
});

test("keeps the colours inside their menu and the menus inside a narrow window", async ({
	page,
	openTool,
}) => {
	await page.setViewportSize({ width: 1024, height: 700 });
	const tool = await openTool("press");
	const last = tool.getByRole("menuitem", { name: "Accent 6", exact: true });
	const expectInside = async () => {
		const colour = await last.boundingBox();
		const menu = await tool.getByRole("menu").filter({ has: last }).last().boundingBox();
		if (colour === null || menu === null) throw new Error("The colours are not shown");
		expect(colour.x + colour.width).toBeLessThan(menu.x + menu.width);
		expect(menu.x + menu.width).toBeLessThanOrEqual(1024);
	};
	await button(tool, "Choose Font Colour").click();
	await expectInside();
	await page.keyboard.press("Escape");
	await button(tool, "Format").click();
	await tool.getByRole("menuitem", { name: "Text", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Font Colour", exact: true }).click();
	await expectInside();
});

test("takes a font and a size typed or chosen from the list", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	await box(tool, "Font").click();
	await expect(tool.getByRole("option", { name: "Inter (Headings)", exact: true })).toBeVisible();
	await tool.getByRole("option", { name: "Lato", exact: true }).click();
	await expect(box(tool, "Font")).toHaveValue("Lato");
	await expect(pages(tool)).toBeFocused();

	await box(tool, "Font").click();
	await page.keyboard.type("Rob");
	await expect(box(tool, "Font")).toHaveValue("Roboto");
	await page.keyboard.press("Enter");
	await expect(word(tool, "Plan")).toHaveCSS("font-family", /^"?Roboto"?,/);

	await page.keyboard.press("ControlOrMeta+Shift+KeyP");
	await expect(box(tool, "Font Size")).toBeFocused();
	await page.keyboard.type("10.5");
	await page.keyboard.press("Enter");
	await expect(box(tool, "Font Size")).toHaveValue("10.5");
	await box(tool, "Font Size").fill("1639");
	await page.keyboard.press("Enter");
	await expect(tool.getByRole("alert")).toHaveText("The number must be between 1 and 1638.");
	await expect(box(tool, "Font Size")).toHaveValue("10.5");
});

test("colours text from the button, the menus and the Colours dialog", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	const item = (name: string) => tool.getByRole("menuitem", { name, exact: true });
	await typeAndSelect(page, tool, "Plan");
	await button(tool, "Font Colour").click();
	await expect(word(tool, "Plan")).toHaveCSS("color", "rgb(255, 0, 0)");

	await button(tool, "Choose Font Colour").click();
	await item("Accent 2").click();
	await expect(word(tool, "Plan")).toHaveCSS("color", "rgb(234, 88, 12)");

	await button(tool, "Format").click();
	await item("Text").click();
	await item("Font Colour").click();
	await item("More Colours").click();
	const dialog = tool.getByRole("dialog", { name: "Colours", exact: true });
	await expect(dialog.getByRole("button", { name: "#FFFFFF", exact: true })).toBeVisible();
	await dialog.getByRole("tab", { name: "Custom", exact: true }).click();
	await expect(dialog.getByRole("textbox", { name: "Hex", exact: true })).toHaveValue("#EA580C");
	await dialog.getByRole("textbox", { name: "Hex", exact: true }).fill("#123456");
	await expect(dialog.getByRole("spinbutton", { name: "Red", exact: true })).toHaveValue("18");
	await dialog.getByRole("spinbutton", { name: "Red", exact: true }).fill("255");
	await expect(dialog.getByRole("textbox", { name: "Hex", exact: true })).toHaveValue("#FF3456");
	await dialog.getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(word(tool, "Plan")).toHaveCSS("color", "rgb(255, 52, 86)");
	await page.keyboard.press("End");
	await page.keyboard.type("s");
	await expect(word(tool, "Plans")).toHaveCSS("color", "rgb(255, 52, 86)");
});

test("goes through the Format menu with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await typeAndSelect(page, tool, "Plan");
	await button(tool, "Format").click();
	await page.keyboard.press("ArrowRight");
	const bold = tool.getByRole("menuitemcheckbox", { name: "Bold", exact: true });
	await expect(bold).toBeFocused();
	await expect(bold).toHaveAttribute("aria-checked", "false");
	await page.keyboard.press("Enter");
	await expect(word(tool, "Plan")).toHaveCSS("font-weight", "700");

	await button(tool, "Choose Font Colour").click();
	await page.keyboard.press("ArrowDown");
	const swatch = (name: string) => tool.getByRole("menuitem", { name, exact: true });
	await expect(swatch("Background 1")).toBeFocused();
	await page.keyboard.press("ArrowRight");
	await expect(swatch("Text 1")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await expect(swatch("Text 1, Lighter 90%")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(button(tool, "Choose Font Colour")).toBeFocused();
});
