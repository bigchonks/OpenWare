import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const sizeDialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Slide Size" });
const question = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Scale Content" });
const field = (tool: FrameLocator, name: string) =>
	sizeDialog(tool).getByRole("spinbutton", { name, exact: true });
/** The page that the slide editor shows, which has the slide's shape. */
const editorPage = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Slide editor" }).locator(".slide-view__page");

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Slide 1 of 3");
}

async function openSubmenu(tool: FrameLocator): Promise<void> {
	await button(tool, "Design").click();
	await tool.getByRole("menuitem", { name: "Slide Size", exact: true }).click();
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await openSubmenu(tool);
	await tool.getByRole("menuitem", { name: "Custom Slide Size", exact: true }).click();
	await expect(sizeDialog(tool)).toBeVisible();
}

/** The width of the slide in the editor against its height. */
async function shape(tool: FrameLocator): Promise<number> {
	const box = await editorPage(tool).boundingBox();
	return (box?.width ?? 0) / (box?.height ?? 1);
}

test("asks how to scale the content, and checks the size that the slides have", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const standard = tool.getByRole("menuitemradio", { name: "Standard (4:3)", exact: true });
	const widescreen = tool.getByRole("menuitemradio", { name: "Widescreen (16:9)", exact: true });
	await openSubmenu(tool);
	await expect(widescreen).toHaveAttribute("aria-checked", "true");
	await standard.click();
	await expect(question(tool)).toBeVisible();
	await expectAccessible(page);
	await button(tool, "Cancel").click();
	await expect(question(tool)).toBeHidden();
	expect(await shape(tool)).toBeCloseTo(16 / 9, 1);

	await openSubmenu(tool);
	await standard.click();
	await button(tool, "Ensure Fit").click();
	await expect(question(tool)).toBeHidden();
	await expect.poll(() => shape(tool)).toBeCloseTo(4 / 3, 1);
	await openSubmenu(tool);
	await expect(standard).toHaveAttribute("aria-checked", "true");
	await expect(widescreen).toHaveAttribute("aria-checked", "false");
});

test("sets a size of its own in the dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openDialog(tool);
	await expectAccessible(page);
	const sizedFor = sizeDialog(tool).getByRole("combobox", { name: "Slides sized for" });
	const slides = sizeDialog(tool).getByRole("group", { name: "Slides", exact: true });
	const notes = sizeDialog(tool).getByRole("group", { name: "Notes, Handouts & Outline" });
	await expect(sizedFor).toHaveValue("Widescreen");
	await expect(field(tool, "Number slides from")).toHaveValue("1");
	await expect(slides.getByRole("radio", { name: "Landscape" })).toBeChecked();
	await expect(notes.getByRole("radio", { name: "Portrait" })).toBeChecked();
	const [width, height] = await Promise.all([
		field(tool, "Width").inputValue(),
		field(tool, "Height").inputValue(),
	]);

	await slides.getByRole("radio", { name: "Portrait" }).check();
	await expect(field(tool, "Width")).toHaveValue(height);
	await expect(field(tool, "Height")).toHaveValue(width);
	await field(tool, "Width").fill("900");
	await expect(sizedFor).toHaveValue("Custom");
	await button(tool, "OK").click();
	await expect(sizeDialog(tool).getByRole("alert")).toHaveText("Width must be from 72 to 4032 pt.");

	await sizedFor.selectOption("On-screen Show (4:3)");
	await slides.getByRole("radio", { name: "Portrait" }).check();
	await button(tool, "OK").click();
	await expect(sizeDialog(tool)).toBeHidden();
	await button(tool, "Maximise").click();
	await expect.poll(() => shape(tool)).toBeCloseTo(3 / 4, 1);
});
