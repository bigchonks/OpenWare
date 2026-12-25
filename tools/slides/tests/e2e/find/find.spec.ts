import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const dialog = (tool: FrameLocator, name: "Find" | "Replace") =>
	tool.getByRole("dialog", { name, exact: true });
const press = (tool: FrameLocator, form: "Find" | "Replace", name: string) =>
	dialog(tool, form).getByRole("button", { name, exact: true }).click();
const box = (tool: FrameLocator, name: string) => tool.getByRole("textbox", { name, exact: true });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });

/** Opens deck.pptx, whose second slide lists Results, Plans and Questions, with the notes Speak slowly. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(status(tool)).toHaveText("Slide 1 of 3");
}

async function openFromMenu(tool: FrameLocator, name: "Find" | "Replace"): Promise<void> {
	await tool.getByRole("button", { name: "Edit", exact: true }).click();
	await tool.getByRole("menuitem", { name, exact: true }).click();
	await expect(dialog(tool, name)).toBeVisible();
}

test("finds text while the dialog keeps the focus, then goes on in the slide", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openFromMenu(tool, "Find");
	const findWhat = box(tool, "Find what");
	await expect(findWhat).toBeFocused();
	await expect(dialog(tool, "Find").getByRole("button", { name: "Find Next" })).toBeDisabled();
	await expectAccessible(page);
	await page.keyboard.type("Plans");
	await page.keyboard.press("Enter");
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await expect(findWhat).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(editor(tool)).toContainText("Plans");

	await page.keyboard.press("Escape");
	await expect(dialog(tool, "Find")).toBeHidden();
	await page.keyboard.type("Goals");
	await expect(editor(tool)).toContainText("Goals");
	await expect(editor(tool)).not.toContainText("Plans");
});

test("shows a problem in the dialog, and finds text in the notes", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await editor(tool).click({ position: { x: 5, y: 5 } });
	await page.keyboard.press("Control+f");
	await box(tool, "Find what").fill("speak");
	await tool.getByRole("checkbox", { name: "Match case", exact: true }).check();
	await press(tool, "Find", "Find Next");
	await expect(dialog(tool, "Find").getByRole("alert")).toHaveText("The search item wasn't found.");
	await expect(tool.getByRole("alert")).toHaveCount(1);
	await tool.getByRole("checkbox", { name: "Match case", exact: true }).uncheck();
	await box(tool, "Find what").press("Enter");
	await expect(tool.getByRole("alert")).toHaveCount(0);
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	await page.keyboard.press("Escape");
	await expect(box(tool, "Notes")).toBeFocused();
	await page.keyboard.type("Talk");
	await expect(box(tool, "Notes")).toHaveText("Talk slowly");
});

test("turns into the Replace dialog and replaces every match as one step", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await openFromMenu(tool, "Find");
	await box(tool, "Find what").fill("s");
	await press(tool, "Find", "Replace");
	await expect(box(tool, "Find what")).toHaveValue("s");
	await box(tool, "Find what").fill("Speak");
	await box(tool, "Replace with").fill("Talk");
	await press(tool, "Replace", "Replace All");
	await expect(dialog(tool, "Replace").getByRole("status")).toHaveText("1 replacement was made.");
	await expectAccessible(page);
	await tool.getByRole("option", { name: "Agenda" }).click();
	await expect(box(tool, "Notes")).toHaveText("Talk slowly");
	await page.keyboard.press("Control+z");
	await expect(box(tool, "Notes")).toHaveText("Speak slowly");

	await page.keyboard.press("Control+h");
	await box(tool, "Find what").fill("Plans");
	await box(tool, "Replace with").fill("Goals");
	await press(tool, "Replace", "Find Next");
	await press(tool, "Replace", "Replace");
	await expect(editor(tool)).toContainText("Goals");
	await press(tool, "Replace", "Close");
	await expect(dialog(tool, "Replace")).toBeHidden();
});
