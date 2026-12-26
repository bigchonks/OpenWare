import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Locator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator, name = "Borders and Shading") =>
	tool.getByRole("dialog", { name, exact: true });
const button = (within: Locator | FrameLocator, name: string) =>
	within.getByRole("button", { name, exact: true });
const box = (within: Locator, name: string) => within.getByRole("combobox", { name, exact: true });
const item = (within: Locator | FrameLocator, name: string) =>
	within.getByRole("menuitem", { name, exact: true });
const side = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const border = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemcheckbox", { name, exact: true });

async function openMenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Borders and Shading").click();
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await openMenu(tool);
	await item(tool, "Borders and Shading Options").click();
	await expect(dialog(tool)).toBeVisible();
}

test("draws borders and shades from the toolbar", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await button(tool, "Borders").click();
	const line = await pages(tool).locator(".border-lines").boundingBox();
	expect(line?.width).toBeGreaterThan(300);
	await button(tool, "Choose Borders").click();
	await expect(border(tool, "Bottom Border")).toHaveAttribute("aria-checked", "true");
	await expect(border(tool, "Inside Vertical Border")).toBeDisabled();
	await expectAccessible(page);
	await border(tool, "Left Border").click();
	await openMenu(tool);
	await item(tool, "Borders").click();
	await expect(border(tool, "Left Border")).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await button(tool, "Choose Shading").click();
	await item(tool, "Yellow").click();
	await expect(pages(tool)).toBeFocused();
	await openDialog(tool);
	await dialog(tool).getByRole("tab", { name: "Shading", exact: true }).click();
	await expect(button(dialog(tool), "Fill")).toHaveAccessibleDescription("Yellow");
});

test("frames a paragraph in the Borders and Shading dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await openDialog(tool);
	const setting = dialog(tool).getByRole("group", { name: "Setting", exact: true });
	await expect(setting.getByRole("radio", { name: "None" })).toBeChecked();
	await expect(box(dialog(tool), "Width").locator("option:checked")).toHaveText("½ pt");
	await expect(box(dialog(tool), "Apply to")).toHaveValue("Paragraph");
	await expectAccessible(page);

	await side(tool, "Top Border").check();
	await expect(setting.getByRole("radio", { name: "Custom" })).toBeChecked();
	await setting.getByRole("radio", { name: "Box" }).check();
	await expect(side(tool, "Left Border")).toBeChecked();
	const lines = dialog(tool).getByRole("listbox", { name: "Style", exact: true });
	await expect(lines.getByRole("option")).toHaveCount(24);
	await lines.getByRole("option", { name: "Double solid lines" }).click();
	await button(dialog(tool), "Colour").click();
	await expect(dialog(tool).getByRole("menuitem").first()).toHaveAccessibleName("Automatic");
	await expectAccessible(page);
	await item(dialog(tool), "Accent 1").click();
	await expect(button(dialog(tool), "Colour")).toBeFocused();
	await expect(button(dialog(tool), "Colour")).toHaveAccessibleDescription("Accent 1");

	await button(dialog(tool), "Options").click();
	const options = dialog(tool, "Border and Shading Options");
	await options.getByRole("spinbutton", { name: "Top", exact: true }).fill("12");
	await expectAccessible(page);
	await button(options, "OK").click();
	await expect(options).toBeHidden();

	await dialog(tool).getByRole("tab", { name: "Shading", exact: true }).click();
	await expect(button(dialog(tool), "Pattern Colour")).toBeDisabled();
	await box(dialog(tool), "Pattern Style").selectOption("20%");
	await expect(button(dialog(tool), "Pattern Colour")).toBeEnabled();
	await expectAccessible(page);
	await button(dialog(tool), "OK").click();
	await expect(dialog(tool)).toBeHidden();

	await openDialog(tool);
	await expect(setting.getByRole("radio", { name: "Box" })).toBeChecked();
	await button(dialog(tool), "Options").click();
	await expect(options.getByRole("spinbutton", { name: "Top", exact: true })).toHaveValue(/^12/);
	await button(options, "Cancel").click();
	await side(tool, "Top Border").uncheck();
	await button(dialog(tool), "Cancel").click();
	await page.keyboard.press("ControlOrMeta+z");
	await openDialog(tool);
	await expect(setting.getByRole("radio", { name: "None" })).toBeChecked();
});

test("the colour picker of the dialog closes alone, and More Colours stands on the dialog", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await openDialog(tool);
	await dialog(tool).getByRole("tab", { name: "Shading", exact: true }).click();
	const fill = button(dialog(tool), "Fill");
	await fill.click();
	await expect(dialog(tool).getByRole("menuitem").first()).toHaveAccessibleName("No Colour");
	await page.keyboard.press("Escape");
	await expect(fill).toBeFocused();
	await expect(dialog(tool)).toBeVisible();

	await fill.click();
	await item(dialog(tool), "More Colours").click();
	const colours = dialog(tool, "Colours");
	await expect(colours).toBeVisible();
	await colours.getByRole("tab", { name: "Custom", exact: true }).click();
	await colours.getByRole("textbox", { name: "Hex", exact: true }).fill("#336699");
	await expectAccessible(page);
	await button(colours, "OK").click();
	await expect(colours).toBeHidden();
	await expect(fill).toHaveAccessibleDescription("#336699");
	await button(dialog(tool), "OK").click();
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("a press on a side of the preview draws it", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await openDialog(tool);
	const preview = dialog(tool).getByRole("img", { name: "Preview", exact: true });
	const area = await preview.boundingBox();
	await preview.click({ position: { x: (area?.width ?? 0) / 2, y: (area?.height ?? 0) * 0.8 } });
	await expect(side(tool, "Bottom Border")).toBeChecked();
	await expect(side(tool, "Top Border")).not.toBeChecked();
});
