import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Printed Watermark", exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const radio = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("radio", { name, exact: true });
const tick = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const watermark = (tool: FrameLocator) => tool.locator("[data-page='0'] .page-watermark");

async function openMenu(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Design", exact: true }).click();
	await item(tool, "Watermark").click();
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await openMenu(tool);
	await item(tool, "Custom Watermark").click();
	await expect(dialog(tool)).toBeVisible();
}

async function start(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan the year");
}

test("puts a watermark of the gallery behind the text and removes it", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await start(page, tool);
	await openMenu(tool);
	await expect(item(tool, "URGENT 2")).toBeVisible();
	await expectAccessible(page);
	await item(tool, "CONFIDENTIAL 1").click();
	await expect(watermark(tool)).toHaveText("CONFIDENTIAL");
	await expect(pages(tool)).toBeFocused();
	await openMenu(tool);
	await item(tool, "Remove Watermark").click();
	await expect(watermark(tool)).toHaveCount(0);
	await page.keyboard.press("ControlOrMeta+z");
	await expect(watermark(tool)).toHaveText("CONFIDENTIAL");
});

test("sets the words, the font and the size in the dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await openDialog(tool);
	await expect(radio(tool, "No watermark")).toBeChecked();
	await expect(box(tool, "Text")).toBeDisabled();
	await expect(button(tool, "Select Picture")).toBeDisabled();
	await expectAccessible(page);

	await radio(tool, "Text watermark").check();
	await expect(box(tool, "Text")).toHaveValue("ASAP");
	await expect(box(tool, "Font")).toHaveValue("Carlito");
	await box(tool, "Text").fill("");
	await button(tool, "OK").click();
	await expect(dialog(tool).getByRole("alert")).toHaveText("Enter the watermark's text.");
	await box(tool, "Text").fill("FOR REVIEW");
	await box(tool, "Size").selectOption("96");
	await button(tool, "Font Colour").click();
	await item(tool, "Red").click();
	await tick(tool, "Semitransparent").uncheck();
	await radio(tool, "Horizontal").check();
	await button(tool, "Apply").click();
	await expect(watermark(tool)).toHaveText("FORREVIEW");
	await expect(dialog(tool)).toBeVisible();
	await expectAccessible(page);
	await button(tool, "OK").click();
	await expect(dialog(tool)).toBeHidden();

	await openDialog(tool);
	await expect(radio(tool, "Text watermark")).toBeChecked();
	await expect(box(tool, "Text")).toHaveValue("FOR REVIEW");
	await expect(box(tool, "Size")).toHaveValue("96");
	await expect(radio(tool, "Horizontal")).toBeChecked();
	await radio(tool, "No watermark").check();
	await button(tool, "OK").click();
	await expect(watermark(tool)).toHaveCount(0);
});

test("puts a picture behind the text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await start(page, tool);
	await openDialog(tool);
	await radio(tool, "Picture watermark").check();
	await button(tool, "OK").click();
	await expect(dialog(tool).getByRole("alert")).toHaveText("Choose a picture for the watermark.");
	const choosing = page.waitForEvent("filechooser");
	await button(tool, "Select Picture").click();
	await (await choosing).setFiles(fixtureFile("press", "photo.png"));
	await expect(dialog(tool)).toContainText("photo.png");
	await box(tool, "Scale").selectOption("50%");
	await expectAccessible(page);
	await button(tool, "OK").click();
	await expect(watermark(tool).locator("image")).toHaveAttribute("width", "150");

	await openDialog(tool);
	await expect(dialog(tool)).toContainText("photo.png");
	await expect(box(tool, "Scale")).toHaveValue("50%");
	await expect(tick(tool, "Washout")).toBeChecked();
	await button(tool, "Cancel").click();
	await tool.getByRole("button", { name: "Web Layout", exact: true }).click();
	await expect(watermark(tool)).toHaveCount(0);
	await openMenu(tool);
	await expect(item(tool, "Custom Watermark")).toBeDisabled();
});
