import { expect, expectAccessible, type FilePayload, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const option = (tool: FrameLocator, list: string, name: string) =>
	tool.getByRole("listbox", { name: list, exact: true }).getByRole("option", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "New Presentation" });
const status = (tool: FrameLocator) => tool.getByRole("status", { name: "Status" });
/** The page that the slide editor shows, which has the slide's background. */
const editorPage = (tool: FrameLocator) =>
	tool.getByRole("region", { name: "Slide editor" }).locator(".slide-view__page");

async function openDialog(tool: FrameLocator): Promise<void> {
	await button(tool, "File").click();
	await tool.getByRole("menuitem", { name: "New from Template", exact: true }).click();
	await expect(dialog(tool)).toBeVisible();
}

test("starts a presentation in the chosen theme and variant", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDialog(tool);
	const themes = tool.getByRole("listbox", { name: "Themes", exact: true });
	await expect(themes.getByRole("option")).toHaveCount(12);
	await expect(option(tool, "Themes", "Openware")).toHaveAttribute("aria-selected", "true");
	await expect(option(tool, "Themes", "Openware")).toBeFocused();
	await expectAccessible(page);

	await option(tool, "Variants", "Variant 3").click();
	await option(tool, "Themes", "Night").click();
	await expect(option(tool, "Variants", "Variant 1")).toHaveAttribute("aria-selected", "true");
	await option(tool, "Variants", "Variant 2").click();
	await button(tool, "Create").click();
	await expect(dialog(tool)).toBeHidden();
	await expect(editorPage(tool)).toHaveCSS("background-color", "rgb(248, 250, 252)");
	await expect(status(tool)).toHaveText("Slide 1 of 1");
});

test("chooses with the keyboard, and asks about unsaved changes", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await button(tool, "New Slide").click();
	await expect(status(tool)).toHaveText("Slide 2 of 2");
	const question = tool.getByRole("dialog", { name: "Save changes?" });

	await openDialog(tool);
	await page.keyboard.press("ArrowDown");
	await expect(option(tool, "Themes", "Night")).toBeFocused();
	await page.keyboard.press("Enter");
	await expect(question).toBeVisible();
	await expect(dialog(tool)).toBeHidden();
	await page.keyboard.press("Escape");
	await expect(question).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 2 of 2");

	await openDialog(tool);
	await option(tool, "Themes", "Night").click();
	await button(tool, "Create").click();
	await question.getByRole("button", { name: "Don't Save", exact: true }).click();
	await expect(status(tool)).toHaveText("Slide 1 of 1");
	await expect(editorPage(tool)).toHaveCSS("background-color", "rgb(11, 17, 32)");
});

test("starts from a file, and names one that is no presentation", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	const browse = async (file: FilePayload) => {
		const asked = page.waitForEvent("filechooser");
		await button(tool, "Browse").click();
		await (await asked).setFiles(file);
	};
	await openDialog(tool);
	await browse({
		name: "notes.txt",
		mimeType: "text/plain",
		buffer: fixtureFile("slides", "deck.pptx").buffer.subarray(0, 40),
	});
	await expect(dialog(tool).getByRole("alert")).toContainText("notes.txt");
	await expect(status(tool)).toHaveText("Slide 1 of 1");

	await browse(fixtureFile("slides", "deck.pptx"));
	await expect(dialog(tool)).toBeHidden();
	await expect(status(tool)).toHaveText("Slide 1 of 3");
	await expect(tool.getByText("Presentation2", { exact: true })).toBeVisible();
});
