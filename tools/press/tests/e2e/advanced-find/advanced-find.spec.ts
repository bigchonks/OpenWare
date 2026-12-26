import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialogOf = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Find and Replace" });
const boxOf = (tool: FrameLocator, name: string) =>
	dialogOf(tool).getByRole("combobox", { name, exact: true });
const buttonOf = (tool: FrameLocator, name: string) =>
	dialogOf(tool).getByRole("button", { name, exact: true });
const itemOf = (tool: FrameLocator, name: string) =>
	dialogOf(tool).getByRole("menuitem", { name, exact: true });

/** Types two lines into a new document and opens the Find and Replace dialog, with everything that it can show. */
async function openAdvanced(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("red fox and Red hen");
	await page.keyboard.press("Enter");
	await page.keyboard.type("infrared");
	await page.keyboard.press("ControlOrMeta+h");
	await expect(boxOf(tool, "Find what")).toBeFocused();
	await buttonOf(tool, "More").click();
	await expect(buttonOf(tool, "Less")).toBeVisible();
}

test("chooses how text is found", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openAdvanced(page, tool);
	const dialog = dialogOf(tool);
	await expectAccessible(page);

	await dialog.getByRole("checkbox", { name: "Match case" }).check();
	await boxOf(tool, "Find what").fill("red");
	await boxOf(tool, "Replace with").fill("blue");
	await buttonOf(tool, "Replace All").click();
	await expect(dialog.getByRole("status")).toHaveText("2 replacements were made.");
	await expect(pages(tool).getByText("blue fox and Red hen", { exact: true })).toBeVisible();

	await dialog.getByRole("checkbox", { name: "Use wildcards" }).check();
	await expect(dialog.getByRole("checkbox", { name: "Match case" })).toBeDisabled();
	await expect(dialog.getByRole("checkbox", { name: "Find whole words only" })).toBeDisabled();
	await boxOf(tool, "Find what").fill("(fox");
	await buttonOf(tool, "Find Next").click();
	await expect(dialog.getByRole("alert")).toContainText("not valid");
	await dialog.getByRole("checkbox", { name: "Use wildcards" }).uncheck();

	await boxOf(tool, "Search").selectOption("Up");
	await boxOf(tool, "Find what").fill("zebra");
	await page.keyboard.press("Enter");
	await expect(dialog.getByRole("alert")).toHaveText("The search item wasn't found.");
	await buttonOf(tool, "Less").click();
	await expect(boxOf(tool, "Search")).toHaveCount(0);
});

test("finds text by its formatting and gives it another", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openAdvanced(page, tool);
	const dialog = dialogOf(tool);
	await expect(buttonOf(tool, "No Formatting")).toBeDisabled();
	await boxOf(tool, "Find what").fill("red");
	await boxOf(tool, "Replace with").focus();
	await buttonOf(tool, "Format").click();
	await itemOf(tool, "Font").click();
	const font = tool.getByRole("dialog", { name: "Replace Font" });
	await font.getByRole("combobox", { name: "Font style" }).selectOption("Bold");
	await font.getByRole("combobox", { name: "Font colour" }).selectOption("Red");
	await font.getByRole("checkbox", { name: "Small caps" }).check();
	await expectAccessible(page);
	await font.getByRole("button", { name: "OK" }).click();
	await expect(font).toBeHidden();
	await expect(boxOf(tool, "Replace with")).toBeFocused();
	await expect(dialog.getByText("Format: Bold, Red, Small caps")).toBeVisible();
	await buttonOf(tool, "Replace All").click();
	await expect(dialog.getByRole("status")).toHaveText("3 replacements were made.");

	await buttonOf(tool, "No Formatting").click();
	await expect(dialog.getByText("Format: Bold")).toHaveCount(0);
	await buttonOf(tool, "Format").click();
	await itemOf(tool, "Paragraph").click();
	const paragraph = tool.getByRole("dialog", { name: "Replace Paragraph" });
	await paragraph.getByRole("combobox", { name: "Alignment" }).selectOption("Centred");
	await paragraph.getByRole("tab", { name: "Line and Page Breaks" }).click();
	await paragraph.getByRole("checkbox", { name: "Keep with next" }).check();
	await expectAccessible(page);
	await paragraph.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByText("Format: Centred, Keep with next")).toBeVisible();

	await boxOf(tool, "Find what").focus();
	await buttonOf(tool, "Format").click();
	await itemOf(tool, "Style").click();
	const style = tool.getByRole("dialog", { name: "Find Style" });
	await style.getByRole("combobox", { name: "Style" }).selectOption("Heading 1");
	await expectAccessible(page);
	await style.getByRole("button", { name: "OK" }).click();
	await expect(dialog.getByText("Format: Style: Heading 1")).toBeVisible();
	await buttonOf(tool, "Format").click();
	await dialog.getByRole("menuitemcheckbox", { name: "Highlight" }).click();
	await expect(dialog.getByText("Format: Style: Heading 1, Highlight")).toBeVisible();
	await buttonOf(tool, "Find Next").click();
	await expect(dialog.getByRole("alert")).toHaveText("The search item wasn't found.");
});

test("puts special characters in the box that the cursor was in", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openAdvanced(page, tool);
	await boxOf(tool, "Find what").fill("hen");
	await buttonOf(tool, "Special").click();
	await expect(itemOf(tool, "Clipboard Contents")).toHaveCount(0);
	await expectAccessible(page);
	await itemOf(tool, "Paragraph Mark").click();
	await expect(boxOf(tool, "Find what")).toHaveValue("hen^p");
	await expect(boxOf(tool, "Find what")).toBeFocused();
	await boxOf(tool, "Replace with").focus();
	await buttonOf(tool, "Special").click();
	await expect(itemOf(tool, "Any Digit")).toHaveCount(0);
	await itemOf(tool, "Em Dash").click();
	await expect(boxOf(tool, "Replace with")).toHaveValue("^+");
	await buttonOf(tool, "Special").click();
	await page.keyboard.press("Escape");
	await expect(dialogOf(tool)).toBeVisible();
	await buttonOf(tool, "Replace All").click();
	await expect(
		pages(tool).getByText("red fox and Red \u2014infrared", { exact: true }),
	).toBeVisible();
});

test("marks and selects every match at once", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openAdvanced(page, tool);
	const dialog = dialogOf(tool);
	await dialog.getByRole("tab", { name: "Find" }).click();
	await expect(buttonOf(tool, "Find In")).toBeDisabled();
	await boxOf(tool, "Find what").fill("red");
	await buttonOf(tool, "Reading Highlight").click();
	await itemOf(tool, "Highlight All").click();
	await expect(dialog.getByRole("status")).toHaveText("3 matches were highlighted.");
	await expect(tool.locator(".found-marks__match--kept")).toHaveCount(3);
	await expectAccessible(page);
	await buttonOf(tool, "Find In").click();
	await expect(dialog.getByRole("menuitem").first()).toHaveText("Main Document");
	await itemOf(tool, "Main Document").click();
	await expect(dialog.getByRole("status")).toHaveText("3 matches were selected.");
	await buttonOf(tool, "Reading Highlight").click();
	await itemOf(tool, "Clear Highlighting").click();
	await expect(tool.locator(".found-marks__match--kept")).toHaveCount(0);
	await pages(tool).focus();
	await page.keyboard.press("Delete");
	await expect(pages(tool).getByText("infra", { exact: true })).toBeVisible();
});
