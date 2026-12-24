import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const reading = (tool: FrameLocator) => tool.getByRole("region", { name: "Reading View" });
const sorter = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slide Sorter" });
const thumbnails = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const notes = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Notes", exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });

/** Opens deck.pptx and makes slide 2 the current one. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await thumbnails(tool).getByRole("option", { name: "Agenda" }).click();
	await expect(status(tool)).toHaveText("Slide 2 of 3");
}

/** Chooses a view in the View menu, where it is checked from then on. */
async function chooseView(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const item = tool.getByRole("menuitemradio", { name, exact: true });
	await button(tool, "View").click();
	await item.click();
	await button(tool, "View").click();
	await expect(item).toHaveAttribute("aria-checked", "true");
	await page.keyboard.press("Escape");
	await expect(item).toBeHidden();
}

test("switches views from the View menu and the status bar", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseView(page, tool, "Slide Sorter");
	await expect(sorter(tool).getByRole("option")).toHaveCount(3);
	await expect(thumbnails(tool)).toBeHidden();
	await expect(editor(tool)).toBeHidden();
	await expect(button(tool, "Notes")).toBeHidden();
	await expect(button(tool, "Slide Sorter")).toHaveAttribute("aria-pressed", "true");

	await chooseView(page, tool, "Outline View");
	await expect(status(tool)).toHaveText("Outline");
	await expect(notes(tool)).toHaveText("Speak slowly");

	await button(tool, "Normal").click();
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await expect(button(tool, "Normal")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Slide Sorter")).toHaveAttribute("aria-pressed", "false");
});

test("moves between the slides of the Slide Sorter and opens one", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Slide Sorter").click();
	const option = (name: string) => sorter(tool).getByRole("option", { name, exact: true });
	await option("Agenda").click();
	await page.keyboard.press("ArrowRight");
	await expect(option("Numbers")).toBeFocused();
	await page.keyboard.press("Home");
	await page.keyboard.press("Shift+ArrowRight");
	await expect(sorter(tool).getByRole("option", { selected: true })).toHaveCount(2);
	await option("Numbers").dblclick();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
	await expect(editor(tool)).toBeVisible();
	await button(tool, "Slide Sorter").click();
	await option("Quarterly review").click();
	await page.keyboard.press("Enter");
	await expect(status(tool)).toHaveText("Slide 1 of 3");
	await expect(editor(tool)).toBeVisible();
});

test("lists titles and body text in the Outline, which selects slides", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseView(page, tool, "Outline View");
	const outline = tool.getByRole("region", { name: "Outline", exact: true });
	await expect(outline.getByRole("listitem").nth(1)).toContainText("AgendaResultsPlansQuestions");
	await expect(outline.getByRole("listitem").nth(2)).toHaveText("Numbers");
	await outline.getByRole("button", { name: "Numbers" }).click();
	await expect(editor(tool).getByRole("group", { name: "Box" })).toBeVisible();
	await expect(outline.getByRole("button", { name: "Numbers" })).toHaveAttribute(
		"aria-current",
		"true",
	);
});

test("shows the notes page with the slide above its notes, to edit there", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseView(page, tool, "Notes Page");
	await expect(status(tool)).toHaveText("Notes 2 of 3");
	const picture = editor(tool).getByRole("img", { name: "Agenda" });
	await expect(picture).toBeVisible();
	await expect(notes(tool)).toHaveText("Speak slowly");
	const [slide, text] = [await picture.boundingBox(), await notes(tool).boundingBox()];
	expect(slide?.width).toBeGreaterThan(100);
	expect(text?.y).toBeGreaterThan((slide?.y ?? 0) + (slide?.height ?? 0));

	await page.keyboard.press("PageDown");
	await expect(status(tool)).toHaveText("Notes 3 of 3");
	await expect(notes(tool)).toHaveText("");
	await notes(tool).click();
	await page.keyboard.type("Pause here");
	await expect(notes(tool)).toHaveText("Pause here");
	await button(tool, "Normal").click();
	await expect(notes(tool)).toHaveText("Pause here");
});

test("plays the slides in Reading View until Escape", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await chooseView(page, tool, "Reading View");
	await expect(reading(tool)).toContainText("Results");
	await expect(thumbnails(tool)).toBeHidden();
	await expect(editor(tool)).toBeHidden();
	await expect(notes(tool)).toBeHidden();

	await reading(tool).click();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
	await page.keyboard.press("Space");
	await expect(reading(tool)).toContainText("End of slide show, click to exit.");
	await page.keyboard.press("p");
	await page.keyboard.press("ArrowLeft");
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await button(tool, "Next").click();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
	await button(tool, "Previous").click();
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await page.keyboard.press("Escape");
	await expect(editor(tool)).toBeVisible();
	await expect(status(tool)).toHaveText("Slide 2 of 3");

	await button(tool, "Reading View").click();
	await expect(reading(tool)).toBeFocused();
	await page.keyboard.press("PageDown");
	await reading(tool).click();
	await reading(tool).click();
	await expect(editor(tool)).toBeVisible();
	await expect(button(tool, "Next")).toBeHidden();
});
