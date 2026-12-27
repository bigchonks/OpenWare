import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const outline = (tool: FrameLocator) => tool.getByRole("region", { name: "Outline", exact: true });
const text = (tool: FrameLocator, name: string) =>
	outline(tool).getByRole("textbox", { name, exact: true });
const slides = (tool: FrameLocator) => outline(tool).getByRole("listitem");
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });

/** Opens deck.pptx in Outline View. */
async function openOutline(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("button", { name: "View", exact: true }).click();
	await tool.getByRole("menuitemradio", { name: "Outline View", exact: true }).click();
	await expect(slides(tool)).toHaveCount(3);
}

test("types titles and text, and starts and joins slides by keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openOutline(page, tool);
	await text(tool, "Slide 3 title").click();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await expect(text(tool, "Slide 4 title")).toBeFocused();
	await page.keyboard.type("Summary");
	await expect(slides(tool).nth(3)).toHaveText("Summary");
	await expect(editor(tool)).toContainText("Summary");
	await page.keyboard.press("Tab");
	await expect(slides(tool)).toHaveCount(3);
	await expect(slides(tool).nth(2)).toHaveText("NumbersSummary");
	await expect(text(tool, "Slide 3 text")).toBeFocused();
	await page.keyboard.type("!");
	await expect(slides(tool).nth(2)).toHaveText("NumbersSummary!");
	await page.keyboard.press("Shift+Tab");
	await expect(text(tool, "Slide 4 title")).toHaveText("Summary!");
});

test("moves the text cursor among the texts, and leaves them on Escape", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openOutline(page, tool);
	await text(tool, "Slide 2 title").click();
	await page.keyboard.press("ArrowDown");
	await expect(text(tool, "Slide 2 text")).toBeFocused();
	await page.keyboard.type("1 ");
	await expect(text(tool, "Slide 2 text")).toContainText("1 Results");
	await page.keyboard.press("Alt+Shift+ArrowDown");
	await expect(text(tool, "Slide 2 text")).toHaveText("Plans1 ResultsQuestions");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("ArrowUp");
	await expect(text(tool, "Slide 2 title")).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(slides(tool).nth(1).getByRole("button")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(text(tool, "Slide 2 title")).toBeFocused();
	await page.keyboard.type("?");
	await expect(text(tool, "Slide 2 title")).toHaveText("Agenda?");
});

test("asks before a title with graphics is demoted, and collapses from the menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openOutline(page, tool);
	const dialog = tool.getByRole("dialog", { name: "Demote" });
	const demote = async () => {
		await text(tool, "Slide 3 title").click({ button: "right" });
		await tool.getByRole("menuitem", { name: "Demote", exact: true }).click();
		await expect(dialog).toContainText("Do you want to continue?");
	};
	await demote();
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(dialog).toBeHidden();
	await expect(slides(tool)).toHaveCount(3);
	await demote();
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(slides(tool)).toHaveCount(2);
	await expect(text(tool, "Slide 2 text")).toHaveText("ResultsPlansQuestionsNumbers");

	await text(tool, "Slide 2 text").click({ button: "right" });
	await tool.getByRole("menuitem", { name: "Collapse", exact: true }).click();
	await expect(slides(tool).nth(1)).toHaveText("Agenda");
	const button = slides(tool).nth(1).getByRole("button");
	await expect(button).toHaveAttribute("aria-expanded", "false");
	await button.dblclick();
	await expect(button).toHaveAttribute("aria-expanded", "true");
});

test("types on the slide beside the Outline as in Normal view", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openOutline(page, tool);
	const title = editor(tool).getByRole("textbox", { name: "Title 1" });
	await editor(tool).getByRole("group", { name: "Title 1", exact: true }).locator("p").click();
	await expect(title).toBeFocused();
	await page.keyboard.press("End");
	await page.keyboard.press("Enter");
	await page.keyboard.type("two");
	await expect(title).toContainText("two");
	await expect(slides(tool)).toHaveCount(3);
	await expect(text(tool, "Slide 1 title")).toContainText("two");
});
