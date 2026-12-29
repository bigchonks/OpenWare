import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });
const styleBox = (tool: FrameLocator) =>
	tool
		.getByRole("toolbar", { name: "Styles", exact: true })
		.getByRole("combobox", { name: "Style", exact: true });
const listed = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "List of styles" }).getByRole("option", { name, exact: true });

const NEW = "Create New Style from Formatting";

async function openCreate(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await button(tool, "Format").click();
	await item(tool, "Styles").click();
	await item(tool, "Create a Style").click();
	await expect(dialog(tool, NEW)).toBeVisible();
}

/** Opens the menu of a style in the Styles pane, which it opens where it is closed. */
async function chooseFor(tool: FrameLocator, style: string, name: string): Promise<void> {
	const pane = tool.getByRole("region", { name: "Styles", exact: true });
	if (await pane.isHidden()) await button(tool, "Styles Pane").click();
	await listed(tool, style).click({ button: "right" });
	await item(tool, name).click();
}

test("makes a style by its name alone, and changes it with the buttons of its form", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openCreate(page, tool);
	const create = dialog(tool, NEW);
	await expect(create.getByRole("textbox", { name: "Name" })).toHaveValue("Style1");
	await expect(create.getByRole("img", { name: "Preview" })).toBeVisible();
	await create.getByRole("textbox", { name: "Name" }).fill("Heading 1");
	await create.getByRole("button", { name: "OK" }).click();
	await expect(create.getByRole("alert")).toHaveText("There is already a style named Heading 1.");
	await create.getByRole("textbox", { name: "Name" }).fill("Note");
	await page.keyboard.press("Enter");
	await expect(create).toBeHidden();
	await expect(styleBox(tool)).toHaveValue("Note");
	await expect(pages(tool)).toBeFocused();

	await chooseFor(tool, "Note", "Modify");
	const modify = dialog(tool, "Modify Style");
	await expect(modify.getByRole("textbox", { name: "Name" })).toHaveValue("Note");
	await expect(modify.getByRole("combobox", { name: "Style type" })).toBeDisabled();
	await expect(modify.getByRole("combobox", { name: "Style based on" })).toHaveValue("Normal");
	await expect(modify.getByRole("radio", { name: "Only in this document" })).toBeChecked();
	await expectAccessible(page);
	await modify.getByRole("button", { name: "Bold" }).click();
	await expect(modify.getByRole("button", { name: "Bold" })).toHaveAttribute(
		"aria-pressed",
		"true",
	);
	await modify.getByRole("button", { name: "Centre" }).click();
	await modify
		.getByRole("combobox", { name: "Style for following paragraph" })
		.selectOption("Quote");
	await modify.getByRole("button", { name: "OK" }).click();
	await expect(modify).toBeHidden();
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "true");
	await pages(tool).focus();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await expect(styleBox(tool)).toHaveValue("Quote");
});

test("sets a style's formatting with the dialogs of its Format menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await chooseFor(tool, "Heading 2", "Modify");
	const modify = dialog(tool, "Modify Style");
	await modify.getByRole("button", { name: "Bold" }).click();
	await modify.getByRole("button", { name: "Centre" }).click();
	const format = async (name: string) => {
		await modify.getByRole("button", { name: "Format", exact: true }).click();
		await modify.getByRole("menuitem", { name, exact: true }).click();
	};
	await format("Font");
	const font = dialog(tool, "Font");
	await expect(font.getByRole("combobox", { name: "Font style" })).toHaveValue("Bold");
	await expect(font.getByRole("button", { name: "Set As Default" })).toHaveCount(0);
	await font.getByRole("combobox", { name: "Size", exact: true }).fill("24");
	await font.getByRole("button", { name: "OK" }).click();
	await expect(font).toBeHidden();
	await expect(modify.getByRole("combobox", { name: "Font Size" })).toHaveValue("24");

	await format("Paragraph");
	const paragraph = dialog(tool, "Paragraph");
	await expect(paragraph.getByRole("combobox", { name: "Alignment" })).toHaveValue("Centred");
	await paragraph.getByRole("spinbutton", { name: "Before" }).fill("99999");
	await paragraph.getByRole("button", { name: "OK" }).click();
	await expect(paragraph.getByRole("alert")).toBeVisible();
	await paragraph.getByRole("button", { name: "Cancel" }).click();
	await expect(modify.getByRole("alert")).toHaveCount(0);

	await format("Tabs");
	const tabs = dialog(tool, "Tabs");
	await tabs.getByRole("spinbutton", { name: "Tab stop position" }).fill("5");
	await tabs.getByRole("button", { name: "OK" }).click();
	await format("Border");
	const borders = dialog(tool, "Borders and Shading");
	await borders.getByRole("radio", { name: "Box" }).check();
	await borders.getByRole("button", { name: "OK" }).click();
	await expect(borders).toBeHidden();
	await format("Numbering");
	const numbering = dialog(tool, "Numbering");
	await numbering.getByRole("radio", { name: "a) b) c)" }).check();
	await numbering.getByRole("button", { name: "OK" }).click();
	await expect(modify.getByText("Numbering: a) b) c)")).toBeVisible();
	await expect(modify.getByText("Tab stops: 141.75 pt, Border: Box")).toBeVisible();

	await modify.getByRole("button", { name: "OK" }).click();
	await expect(modify).toBeHidden();
	await listed(tool, "Heading 2").click();
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Centre")).toHaveAttribute("aria-pressed", "true");
	await expect(tool.getByRole("combobox", { name: "Font Size" })).toHaveValue("24");
});

test("shows all the settings of a new style, and those that a style of text has", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openCreate(page, tool);
	const create = dialog(tool, NEW);
	await create.getByRole("button", { name: "Modify" }).click();
	await expect(create.getByRole("combobox", { name: "Style type" })).toBeEnabled();
	await expect(create.getByRole("checkbox", { name: "Add to the Styles gallery" })).toBeChecked();
	await create.getByRole("combobox", { name: "Style type" }).selectOption("Character");
	await expect(
		create.getByRole("combobox", { name: "Style for following paragraph" }),
	).toBeDisabled();
	await expect(create.getByRole("checkbox", { name: "Automatically update" })).toBeDisabled();
	await expect(create.getByRole("button", { name: "Centre" })).toBeDisabled();
	await create.getByRole("button", { name: "Format", exact: true }).click();
	await expect(create.getByRole("menuitem", { name: "Paragraph" })).toBeDisabled();
	await page.keyboard.press("Escape");
	await expect(create.getByRole("button", { name: "Format", exact: true })).toBeFocused();
	await create.getByRole("combobox", { name: "Style type" }).selectOption("Paragraph");
	await create.getByRole("textbox", { name: "Name" }).fill("Aside");
	await create.getByRole("combobox", { name: "Font Size" }).fill("30");
	await create.getByRole("button", { name: "OK" }).click();
	await expect(create).toBeHidden();
	await expect(styleBox(tool)).toHaveValue("Aside");
	await expect(tool.getByRole("combobox", { name: "Font Size" })).toHaveValue("30");
});

test("renames, updates, delists and deletes a style from its menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openCreate(page, tool);
	await dialog(tool, NEW).getByRole("button", { name: "OK" }).click();
	await chooseFor(tool, "Style1", "Rename");
	const rename = dialog(tool, "Rename Style");
	await expect(rename.getByRole("textbox", { name: "Name" })).toHaveValue("Style1");
	await rename.getByRole("textbox", { name: "Name" }).fill("Remark");
	await rename.getByRole("button", { name: "OK" }).click();
	await expect(styleBox(tool)).toHaveValue("Remark");

	await button(tool, "Align Right").click();
	await chooseFor(tool, "Remark", "Update Remark to Match Selection");
	await chooseFor(tool, "Remark", "Remove from Styles Gallery");
	await button(tool, "Styles Pane").click();
	await button(tool, "Format").click();
	await item(tool, "Styles").click();
	const gallery = tool.getByRole("menuitemradio");
	await expect(gallery.filter({ hasText: "Normal" })).toBeVisible();
	await expect(gallery.filter({ hasText: "Remark" })).toHaveCount(0);
	await page.keyboard.press("Escape");
	await page.keyboard.press("Escape");

	await chooseFor(tool, "Remark", "Delete Remark");
	const remove = dialog(tool, "Delete Style");
	await expect(remove).toContainText("Do you want to delete style Remark from the document?");
	await remove.getByRole("button", { name: "Cancel" }).click();
	await expect(styleBox(tool)).toHaveValue("Remark");
	await chooseFor(tool, "Remark", "Delete Remark");
	await remove.getByRole("button", { name: "Delete" }).click();
	await expect(styleBox(tool)).toHaveValue("Normal");
	await expect(button(tool, "Align Left")).toHaveAttribute("aria-pressed", "true");
});

test("changes a style from the Apply Styles dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Shift+KeyS");
	const apply = dialog(tool, "Apply Styles");
	await apply.getByRole("button", { name: "Modify" }).click();
	const modify = dialog(tool, "Modify Style");
	await expect(modify.getByRole("textbox", { name: "Name" })).toHaveValue("Normal");
	await expect(modify.getByRole("combobox", { name: "Style based on" })).toBeDisabled();
	await expect(modify.getByRole("checkbox", { name: "Automatically update" })).toBeDisabled();
	await modify.getByRole("button", { name: "Italic" }).click();
	await modify.getByRole("button", { name: "OK" }).click();
	await expect(modify).toBeHidden();
	await expect(button(tool, "Italic")).toHaveAttribute("aria-pressed", "true");
});
