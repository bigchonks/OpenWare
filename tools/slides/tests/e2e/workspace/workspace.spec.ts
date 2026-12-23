import { expect, type FilePayload, fixtureFile, test, testFile } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function openFile(page: Page, tool: FrameLocator, file: FilePayload): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await tool.getByRole("button", { name: "File", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Open", exact: true }).click();
	await (await chooser).setFiles(file);
}

const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
const slides = (tool: FrameLocator) => tool.getByRole("listbox", { name: "Slides" });
const editor = (tool: FrameLocator) => tool.getByRole("region", { name: "Slide editor" });

test("starts with a new presentation, whose empty placeholders show prompts", async ({
	openTool,
}) => {
	const tool = await openTool("slides");
	await expect(slides(tool).getByRole("option")).toHaveCount(1);
	await expect(slides(tool).getByRole("option", { name: "Slide 1", exact: true })).toBeVisible();
	await expect(status(tool)).toHaveText("Slide 1 of 1");
	await expect(editor(tool).getByRole("group", { name: "Title 1" })).toBeVisible();
	await expect(editor(tool).getByRole("group", { name: "Subtitle 2" })).toHaveText("");
});

test("opens a presentation and moves through its slides", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openFile(page, tool, fixtureFile("slides", "deck.pptx"));
	await expect(slides(tool).getByRole("option")).toHaveCount(3);

	const agenda = slides(tool).getByRole("option", { name: "Agenda", exact: true });
	await agenda.click();
	await expect(agenda).toHaveAttribute("aria-selected", "true");
	await expect(status(tool)).toHaveText("Slide 2 of 3");
	const content = editor(tool).getByRole("group", { name: "Content Placeholder 2" });
	await expect(content.locator("p")).toHaveText(["Results", "Plans", "Questions"]);

	await agenda.press("ArrowDown");
	const numbers = slides(tool).getByRole("option", { name: "Numbers", exact: true });
	await expect(numbers).toBeFocused();
	await expect(status(tool)).toHaveText("Slide 3 of 3");
	await expect(editor(tool).getByRole("group", { name: "Box", exact: true })).toHaveText("Box");
	await agenda.click({ modifiers: ["Shift"] });
	await expect(slides(tool).getByRole("option", { selected: true })).toHaveCount(2);
});

test("asks to save changes before a new presentation", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openFile(page, tool, fixtureFile("slides", "deck.pptx"));
	await expect(status(tool)).toHaveText("Slide 1 of 3");
	await tool.getByRole("button", { name: "New Slide", exact: true }).click();
	await expect(status(tool)).toHaveText("Slide 2 of 4");

	const startNew = async () => {
		await tool.getByRole("button", { name: "File", exact: true }).click();
		await tool.getByRole("menuitem", { name: "New", exact: true }).click();
	};
	const dialog = tool.getByRole("dialog", { name: "Save changes?" });
	await startNew();
	await expect(dialog).toContainText("Do you want to save the changes you made to deck.pptx?");
	await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
	await expect(dialog).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 2 of 4");

	await startNew();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 2 of 4");

	const download = page.waitForEvent("download");
	await startNew();
	await dialog.getByRole("button", { name: "Save", exact: true }).click();
	expect((await download).suggestedFilename()).toBe("deck.pptx");
	await expect(status(tool)).toHaveText("Slide 1 of 1");

	await tool.getByRole("button", { name: "New Slide", exact: true }).click();
	await startNew();
	await dialog.getByRole("button", { name: "Don't Save", exact: true }).click();
	await expect(status(tool)).toHaveText("Slide 1 of 1");
});

test("names a file it cannot open and keeps the presentation", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openFile(page, tool, fixtureFile("slides", "deck.pptx"));
	await openFile(page, tool, testFile("broken.pptx", "not a presentation"));
	await expect(tool.getByRole("alert")).toContainText("broken.pptx");
	await expect(slides(tool).getByRole("option")).toHaveCount(3);
});
