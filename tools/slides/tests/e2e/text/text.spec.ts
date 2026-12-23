import { expect, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });
const text = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("textbox", { name, exact: true });
const paragraphs = (tool: FrameLocator, name: string) =>
	editor(tool).getByRole("group", { name, exact: true }).locator("p");
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menu", { name: "Text" }).getByRole("menuitem", { name, exact: true });

/** Opens deck.pptx and puts the text cursor at the end of the paragraph reading `words`. */
async function editAfter(
	page: Page,
	tool: FrameLocator,
	place: { slide: string; object: string; words: string },
): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await tool.getByRole("option", { name: place.slide, exact: true }).click();
	await paragraphs(tool, place.object).getByText(place.words, { exact: true }).click();
	await expect(text(tool, place.object)).toBeFocused();
	await page.keyboard.press("End");
}

const TITLE = { slide: "Quarterly review", object: "Title 1", words: "Quarterly review" };
const PLANS = { slide: "Agenda", object: "Content Placeholder 2", words: "Plans" };

test("moves and deletes by words with Ctrl", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editAfter(page, tool, TITLE);
	const title = paragraphs(tool, "Title 1");
	await page.keyboard.press("Control+ArrowLeft");
	await page.keyboard.press("Shift+End");
	await page.keyboard.type("Report");
	await expect(title).toHaveText("Quarterly Report");
	await page.keyboard.press("Control+Backspace");
	await page.keyboard.press("Backspace");
	await expect(title).toHaveText("Quarterly");
	await page.keyboard.press("Control+Home");
	await page.keyboard.press("Control+Delete");
	await expect(title).toHaveText("");
});

test("goes on with a selection made leftwards from its start", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editAfter(page, tool, TITLE);
	await page.keyboard.press("Shift+ArrowLeft");
	await page.keyboard.press("Control+Shift+ArrowLeft");
	await page.keyboard.press("Shift+ArrowLeft");
	await page.keyboard.press("Shift+ArrowLeft");
	await page.keyboard.type("!");
	await expect(paragraphs(tool, "Title 1")).toHaveText("Quarterl!");
});

test("selects, joins and splits paragraphs with the keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editAfter(page, tool, PLANS);
	const points = paragraphs(tool, "Content Placeholder 2");
	await page.keyboard.press("Home");
	await page.keyboard.press("Control+Shift+ArrowDown");
	await page.keyboard.type("Goals");
	await expect(points).toHaveText(["Results", "Goals", "Questions"]);
	await page.keyboard.press("Control+Home");
	await page.keyboard.press("Backspace");
	await expect(points).toHaveText(["Results", "Goals", "Questions"]);
	await page.keyboard.press("Control+ArrowDown");
	await page.keyboard.press("Backspace");
	await expect(points).toHaveText(["ResultsGoals", "Questions"]);
	await page.keyboard.press("Enter");
	await page.keyboard.press("ControlOrMeta+a");
	await page.keyboard.type("Done");
	await expect(points).toHaveText(["Done"]);
});

test("cuts, copies and pastes from the menu of the text", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editAfter(page, tool, TITLE);
	const title = paragraphs(tool, "Title 1");
	const words = title.getByText("Quarterly");
	await words.click({ button: "right" });
	for (const name of ["Font", "Paragraph", "Bullets", "Numbering", "Link", "New Comment"]) {
		await expect(item(tool, name)).toBeDisabled();
	}
	await expect(item(tool, "Paste")).toBeEnabled();
	await page.keyboard.press("Escape");
	await expect(text(tool, "Title 1")).toBeFocused();

	await page.keyboard.press("ControlOrMeta+a");
	await words.click({ button: "right" });
	await item(tool, "Copy").click();
	await expect(text(tool, "Title 1")).toBeFocused();
	await page.keyboard.type("Say ");
	await title.getByText("Say").click({ button: "right" });
	await item(tool, "Paste").click();
	await expect(title).toContainText("Quarterly review");

	await page.keyboard.press("ControlOrMeta+a");
	await words.click({ button: "right" });
	await item(tool, "Cut").click();
	await expect(title).toHaveText("");
	await page.keyboard.type("New");
	await expect(title).toHaveText("New");
});

test("tells how to paste what another app copied", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await editAfter(page, tool, TITLE);
	await paragraphs(tool, "Title 1").click({ button: "right" });
	await item(tool, "Paste").click();
	await expect(tool.getByRole("alert")).toContainText("Ctrl+V");
	await expect(paragraphs(tool, "Title 1")).toHaveText("Quarterly review");
});
