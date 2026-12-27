import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator, name = "Borders and Shading") =>
	tool.getByRole("dialog", { name, exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const radio = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("radio", { name, exact: true });
const side = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const accept = (tool: FrameLocator, name?: string) =>
	dialog(tool, name).getByRole("button", { name: "OK", exact: true }).click();
const lines = (tool: FrameLocator) => tool.locator("[data-page='0'] .border-lines path");

async function openDialog(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Page Borders", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

async function start(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
	await openDialog(tool);
}

test("draws a border round the pages", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	const tab = dialog(tool).getByRole("tab", { name: "Page Border", exact: true });
	await expect(tab).toHaveAttribute("aria-selected", "true");
	await expect(radio(tool, "None")).toBeChecked();
	await expect(box(tool, "Apply to")).toHaveValue("Whole document");
	await expectAccessible(page);

	await radio(tool, "Box").check();
	await expect(side(tool, "Left Border")).toBeChecked();
	await box(tool, "Width").selectOption("1.5");
	await accept(tool);
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect(lines(tool)).toHaveCount(4);

	await openDialog(tool);
	await expect(radio(tool, "Box")).toBeChecked();
	await side(tool, "Left Border").uncheck();
	await expect(radio(tool, "Custom")).toBeChecked();
	await accept(tool);
	await expect(lines(tool)).toHaveCount(3);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(lines(tool)).toHaveCount(4);
});

test("draws a border of art, whose width is typed", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await radio(tool, "Box").check();
	await box(tool, "Art").selectOption("Stars");
	const width = dialog(tool).getByRole("spinbutton", { name: "Width", exact: true });
	await expect(width).toHaveValue("12");
	await width.fill("40");
	await accept(tool);
	await expect(dialog(tool).getByRole("alert")).toHaveText("Width must be between 1 and 31 pt.");
	await expectAccessible(page);
	await width.fill("20");
	await accept(tool);
	await expect(dialog(tool)).toBeHidden();
	await expect(lines(tool)).toHaveCount(4);
	await openDialog(tool);
	await expect(width).toHaveValue("20");
	await dialog(tool)
		.getByRole("listbox", { name: "Style", exact: true })
		.getByRole("option", { name: "Dotted" })
		.click();
	await expect(box(tool, "Art")).toHaveValue("(none)");
	await expect(box(tool, "Width").locator("option:checked")).toHaveText("½ pt");
});

test("measures a border from the text in the options", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await radio(tool, "Box").check();
	await dialog(tool).getByRole("button", { name: "Options", exact: true }).click();
	const name = "Border and Shading Options";
	const options = dialog(tool, name).getByRole("group", { name: "Page border options" });
	const top = options.getByRole("spinbutton", { name: "Top", exact: true });
	const header = options.getByRole("checkbox", { name: "Surround header" });
	await expect(top).toHaveValue("24");
	await expect(header).toBeDisabled();
	await expectAccessible(page);
	await options.getByRole("combobox", { name: "Measure from" }).selectOption("Text");
	await expect(top).toHaveValue("1");
	await expect(header).toBeEnabled();
	await top.fill("10");
	await header.uncheck();
	await accept(tool, name);
	await accept(tool);
	await expect(dialog(tool)).toBeHidden();
	await openDialog(tool);
	await dialog(tool).getByRole("button", { name: "Options", exact: true }).click();
	await expect(top).toHaveValue("10");
	await expect(header).not.toBeChecked();
});

test("sets paragraph and page borders in one step", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await radio(tool, "Box").check();
	await dialog(tool).getByRole("tab", { name: "Borders", exact: true }).click();
	await expect(radio(tool, "None")).toBeChecked();
	await radio(tool, "Box").check();
	await accept(tool);
	await expect(lines(tool)).toHaveCount(8);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(lines(tool)).toHaveCount(0);
});
