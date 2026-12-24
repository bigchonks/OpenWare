import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool
		.getByRole("toolbar", { name: "Paragraph", exact: true })
		.getByRole("button", { name, exact: true });
const format = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const dialogOf = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

test("numbers paragraphs from the toolbar and its library", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Milk");
	await button(tool, "Numbering").click();
	await expect(button(tool, "Numbering")).toHaveAttribute("aria-pressed", "true");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("Enter");
	await page.keyboard.type("Eggs");
	await expect(pages(tool).getByText("2.", { exact: true })).toBeVisible();

	await button(tool, "Choose Numbering").click();
	await expect(format(tool, "1. 2. 3.")).toHaveAttribute("aria-checked", "true");
	await expectAccessible(page);
	await format(tool, "A. B. C.").click();
	await expect(pages(tool).getByText("B.", { exact: true })).toBeVisible();

	await button(tool, "Numbering").click();
	await expect(pages(tool).getByText("B.", { exact: true })).toHaveCount(0);
	await expect(button(tool, "Numbering")).toHaveAttribute("aria-pressed", "false");
});

test("opens the number formats from the Format menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Numbering", exact: true }).click();
	await expect(format(tool, "None")).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await expect(format(tool, "1) 2) 3)")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(pages(tool).getByText("1)", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
});

test("defines a number format with a font of its own", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Mix");
	await button(tool, "Choose Numbering").click();
	await tool.getByRole("menuitem", { name: "Define New Number Format", exact: true }).click();
	const dialog = dialogOf(tool, "Define New Number Format");
	const style = dialog.getByRole("combobox", { name: "Number style" });
	const text = dialog.getByRole("textbox", { name: "Number format" });
	await expect(style).toHaveValue("1, 2, 3, …");
	await expect(text).toHaveValue("%1.");
	await expect(dialog.getByRole("combobox", { name: "Alignment" })).toHaveValue("Left");
	await style.selectOption("I, II, III, …");
	await text.fill("Step");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByRole("alert")).toContainText("The number format must hold %1 once");
	await text.fill("Step %1:");
	await expect(dialog.getByText("Step III:")).toBeVisible();
	await dialog.getByRole("button", { name: "Font", exact: true }).click();
	const font = dialogOf(tool, "Font");
	await font.getByRole("combobox", { name: "Font name" }).selectOption("Lato");
	await font.getByRole("combobox", { name: "Font colour" }).selectOption("Dark Red");
	await expectAccessible(page);
	await font.getByRole("button", { name: "OK" }).click();
	await expectAccessible(page);
	const previewed = dialog.getByText("Step III:");
	const hasFont = () =>
		previewed.evaluate(() => [...document.fonts].some(({ family }) => /^"?Lato"?$/.test(family)));
	await expect.poll(hasFont).toBe(true);
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	const label = pages(tool).getByText("Step I:", { exact: true });
	await expect(label).toHaveCSS("color", "rgb(192, 0, 0)");
	await expect(pages(tool)).toBeFocused();

	await button(tool, "Choose Numbering").click();
	const own = format(tool, "Format Step I: Step II: Step III:");
	await expect(own).toHaveAttribute("aria-checked", "true");
});
