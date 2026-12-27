import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const option = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemcheckbox", { name, exact: true });
const sheet = (tool: FrameLocator, page: number) => tool.locator(`[data-page="${page - 1}"]`);
const region = (tool: FrameLocator, name: string) =>
	pages(tool).getByRole("group", { name, exact: true });
const dialog = (tool: FrameLocator, name: string) =>
	tool.getByRole("dialog", { name, exact: true });

async function openFile(page: Page, tool: FrameLocator, name: string): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", name));
	await expect(tool.getByText(name, { exact: true })).toBeVisible();
}

async function editHeader(tool: FrameLocator): Promise<void> {
	await menu(tool, "Insert").click();
	await item(tool, "Header").click();
	await item(tool, "Edit Header").click();
	await expect(menu(tool, "Header & Footer")).toBeVisible();
}

async function openOptions(tool: FrameLocator): Promise<void> {
	await menu(tool, "Header & Footer").click();
}

test("gives the first page a header of its own and hides the text", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openFile(page, tool, "long.docx");
	await editHeader(tool);
	await page.keyboard.type("Report");
	await openOptions(tool);
	await expect(option(tool, "Different First Page")).not.toBeChecked();
	await expect(option(tool, "Show Document Text")).toBeChecked();
	await expect(option(tool, "Link to Previous")).toBeDisabled();
	await expectAccessible(page);
	await option(tool, "Different First Page").click();
	await expect(region(tool, "First Page Header")).toBeVisible();
	await page.keyboard.type("Cover");
	await expect(sheet(tool, 1)).toContainText("Cover");
	await expect(sheet(tool, 1)).not.toContainText("Report");
	await openOptions(tool);
	await expect(option(tool, "Different First Page")).toBeChecked();
	await option(tool, "Show Document Text").click();
	await expect(sheet(tool, 1).getByText("Chapter 1", { exact: true })).toBeHidden();
	await expectAccessible(page);
	await page.keyboard.press("Alt+Shift+C");
	await expect(sheet(tool, 1).getByText("Chapter 1", { exact: true })).toBeVisible();
});

test("asks before a header is linked to the previous section's", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await editHeader(tool);
	await page.keyboard.type("Shared");
	await page.keyboard.press("Alt+Shift+C");
	await menu(tool, "Layout").click();
	await item(tool, "Breaks").click();
	await item(tool, "Next Page").click();
	await editHeader(tool);
	await openOptions(tool);
	await expect(option(tool, "Link to Previous")).toBeChecked();
	await option(tool, "Link to Previous").click();
	await page.keyboard.type("Own ");
	await expect(sheet(tool, 2)).toContainText("Own Shared");
	await openOptions(tool);
	await option(tool, "Link to Previous").click();
	const question = dialog(tool, "Link to Previous");
	await expect(question).toContainText(
		"Do you want to delete this header and use the previous section's?",
	);
	await expectAccessible(page);
	await question.getByRole("button", { name: "Cancel" }).click();
	await expect(sheet(tool, 2)).toContainText("Own Shared");
	await openOptions(tool);
	await option(tool, "Link to Previous").click();
	await question.getByRole("button", { name: "Yes" }).click();
	await expect(question).toBeHidden();
	await expect(sheet(tool, 2)).not.toContainText("Own");
	await expect(pages(tool)).toBeFocused();
});

test("inserts an alignment tab and the file's name, and moves the header", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openFile(page, tool, "report.docx");
	await editHeader(tool);
	await openOptions(tool);
	await item(tool, "Insert Alignment Tab").click();
	const tab = dialog(tool, "Alignment Tab");
	await expect(tab.getByRole("radio", { name: "Left" })).toBeChecked();
	await tab.getByRole("radio", { name: "Right" }).check();
	await tab.getByRole("combobox", { name: "Align relative to" }).selectOption("Indent");
	await tab.getByRole("radio", { name: "Dashes" }).check();
	await expectAccessible(page);
	await tab.getByRole("button", { name: "OK" }).click();
	await expect(tab).toBeHidden();
	await openOptions(tool);
	await item(tool, "Document Info").click();
	await item(tool, "File Name").click();
	await expect(region(tool, "Header")).toContainText("report.docx");

	await openOptions(tool);
	await item(tool, "Position").click();
	const position = dialog(tool, "Header and Footer Position");
	const top = position.getByRole("spinbutton", { name: "Header Position from Top" });
	await expect(top).toHaveValue("1.25");
	await expect(
		position.getByRole("spinbutton", { name: "Footer Position from Bottom" }),
	).toHaveValue("1.25");
	await expectAccessible(page);
	await top.fill("99");
	await position.getByRole("button", { name: "OK" }).click();
	await expect(position.getByRole("alert")).toContainText(
		"Header Position from Top must be between",
	);
	await top.fill("2");
	await page.keyboard.press("Enter");
	await expect(position).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});
