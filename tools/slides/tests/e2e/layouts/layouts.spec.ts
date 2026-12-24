import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const object = (tool: FrameLocator, name: string) =>
	tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name, exact: true });

/** Opens deck.pptx on its second slide, whose layout is Title and Content. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: "Agenda", exact: true }).click();
	await expect(object(tool, "Content Placeholder 2")).toContainText("Results");
}

test("changes the layout from the Slide menu, and resets the slide", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Slide").click();
	await item(tool, "Layout").click();
	await expect(tool.getByRole("menuitemradio")).toHaveCount(11);
	await expect(choice(tool, "Title and Content")).toHaveAttribute("aria-checked", "true");
	await expect(choice(tool, "Title Only")).toHaveAttribute("aria-checked", "false");
	await choice(tool, "Two Content").click();
	await expect(object(tool, "Content Placeholder 2")).toContainText("Results");
	await expect(object(tool, "Content Placeholder 3")).toBeVisible();

	await object(tool, "Content Placeholder 3").click({ position: { x: 4, y: 4 } });
	await page.keyboard.press("Escape");
	await page.keyboard.press("Delete");
	await expect(object(tool, "Content Placeholder 3")).toHaveCount(0);
	await button(tool, "Slide").click();
	await item(tool, "Reset Slide").click();
	await expect(object(tool, "Content Placeholder 3")).toBeVisible();
});

test("changes the layout from the gallery of the Slides toolbar", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const gallery = tool.getByRole("toolbar", { name: "Slides" }).getByRole("button", {
		name: "Layout",
		exact: true,
	});
	await gallery.focus();
	await page.keyboard.press("Enter");
	await expect(choice(tool, "Title Slide")).toBeFocused();
	await choice(tool, "Section Header").click();
	await expect(object(tool, "Content Placeholder 2")).toContainText("Results");
	await gallery.click();
	await expect(choice(tool, "Section Header")).toHaveAttribute("aria-checked", "true");
});
