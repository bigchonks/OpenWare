import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const notes = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Notes", exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const thumbnail = (tool: FrameLocator, name: string) =>
	tool.getByRole("listbox", { name: "Slides" }).getByRole("option", { name, exact: true });

async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(thumbnail(tool, "Agenda")).toBeVisible();
}

test("types, corrects and keeps the notes of each slide", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await expect(notes(tool)).toHaveText("");
	await expect(notes(tool)).toHaveAttribute("aria-placeholder", "Click to add notes");
	await notes(tool).click();
	await page.keyboard.type("Welcome alll");
	await page.keyboard.press("Backspace");
	await page.keyboard.press("Enter");
	await page.keyboard.type("Then");
	await page.keyboard.press("Home");
	await page.keyboard.type("And ");
	await expect(notes(tool).locator("p")).toHaveText(["Welcome all", "And Then"]);

	await thumbnail(tool, "Agenda").click();
	await expect(notes(tool)).toHaveText("Speak slowly");
	await thumbnail(tool, "Quarterly review").click();
	await expect(notes(tool).locator("p")).toHaveText(["Welcome all", "And Then"]);

	await notes(tool).click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("Delete");
	await expect(notes(tool)).toHaveText("");
});

test("formats the notes that are selected", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await thumbnail(tool, "Agenda").click();
	await notes(tool).click();
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.press("Control+b");
	await expect(notes(tool).locator("span")).toHaveCSS("font-weight", "700");
	await button(tool, "Italic").click();
	await expect(notes(tool).locator("span")).toHaveCSS("font-style", "italic");
	await expect(
		tool.getByRole("region", { name: "Slide editor" }).getByRole("group", { name: "Title 1" }),
	).toHaveText("Agenda");
});

test("shows and hides the notes pane from the status bar, the View menu and the keyboard", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	const toggle = button(tool, "Notes");
	await expect(toggle).toHaveAttribute("aria-pressed", "true");
	await toggle.click();
	await expect(notes(tool)).toBeHidden();
	await expect(toggle).toHaveAttribute("aria-pressed", "false");
	await expect(tool.getByRole("tooltip")).toHaveText("Notes (Shift+Alt+N)");

	await page.keyboard.press("Shift+Alt+n");
	await expect(notes(tool)).toBeVisible();
	const item = tool.getByRole("menuitemcheckbox", { name: "Notes", exact: true });
	await button(tool, "View").click();
	await expect(item).toHaveAttribute("aria-checked", "true");
	await item.click();
	await expect(notes(tool)).toBeHidden();

	await button(tool, "Slide Sorter").click();
	await button(tool, "View").click();
	await expect(item).toBeDisabled();
});
