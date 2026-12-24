import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Navigation" });
const searchBox = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Search document" });
const dialogOf = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Find and Replace" });

async function openFixture(page: Page, tool: FrameLocator, name: string): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	const chooser = page.waitForEvent("filechooser");
	await page.keyboard.press("ControlOrMeta+o");
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

test("searches from the Navigation pane and goes through the results", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "long.docx");
	await page.keyboard.press("ControlOrMeta+f");
	await expect(searchBox(tool)).toBeFocused();
	await page.keyboard.type("harbour");
	await expect(searchBox(tool)).toBeFocused();
	await expect(pane(tool).getByRole("status")).toHaveText("5 results");
	const options = pane(tool).getByRole("option");
	await expect(options).toHaveCount(5);
	await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
	await expectAccessible(page);

	await button(tool, "Next Result").click();
	await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
	await options.nth(4).click();
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Page 5 of 5");
	await pane(tool).getByRole("listbox", { name: "Results" }).focus();
	await page.keyboard.press("ArrowDown");
	await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");

	await searchBox(tool).fill("zebra");
	await expect(pane(tool).getByRole("status")).toHaveText("No matches");
	await expect(button(tool, "Next Result")).toBeDisabled();
	await searchBox(tool).press("Escape");
	await expect(searchBox(tool)).toHaveValue("");
	await pane(tool).getByRole("button", { name: "Close" }).click();
	await expect(pane(tool)).toHaveCount(0);
	await expect(pages(tool)).toBeFocused();
});

test("finds and replaces from the dialog, which stays open beside the document", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFixture(page, tool, "report.docx");
	await page.keyboard.press("ControlOrMeta+h");
	const dialog = dialogOf(tool);
	const findWhat = dialog.getByRole("combobox", { name: "Find what" });
	await expect(findWhat).toBeFocused();
	await expect(dialog.getByRole("button", { name: "Find Next" })).toBeDisabled();
	await findWhat.fill("zebra");
	await page.keyboard.press("Enter");
	await expect(dialog.getByRole("alert")).toHaveText("The search item wasn't found.");
	await expectAccessible(page);

	await findWhat.fill("results");
	await dialog.getByRole("combobox", { name: "Replace with" }).fill("outcomes");
	await dialog.getByRole("button", { name: "Replace All" }).click();
	await expect(dialog.getByRole("status")).toHaveText("2 replacements were made.");
	await expect(pages(tool).getByText("Outcomes", { exact: true })).toBeVisible();

	await pages(tool).focus();
	await page.keyboard.press("ControlOrMeta+z");
	await expect(pages(tool).getByText("Results", { exact: true })).toBeVisible();
	await expect(dialog).toBeVisible();
	await findWhat.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("asks whether Replace All goes on after the selected text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("red and red");
	await page.keyboard.press("Enter");
	await page.keyboard.type("red");
	await page.keyboard.press("ArrowUp");
	await page.keyboard.press("Home");
	await page.keyboard.press("Shift+End");
	await button(tool, "Edit").click();
	await tool.getByRole("menuitem", { name: "Replace", exact: true }).click();
	const dialog = dialogOf(tool);
	await expect(dialog.getByRole("combobox", { name: "Find what" })).toHaveValue("red and red");
	await dialog.getByRole("combobox", { name: "Find what" }).fill("red");
	await dialog.getByRole("combobox", { name: "Replace with" }).fill("blue");
	await dialog.getByRole("button", { name: "Replace All" }).click();
	const question = tool.getByRole("dialog", {
		name: "Do you want to search the rest of the document?",
	});
	await expect(question).toBeVisible();
	await expectAccessible(page);
	await question.getByRole("button", { name: "No" }).click();
	await expect(dialog.getByRole("status")).toHaveText("2 replacements were made.");
	await expect(pages(tool).getByText("blue and blue", { exact: true })).toBeVisible();
	await expect(pages(tool).getByText("red", { exact: true })).toBeVisible();
});
