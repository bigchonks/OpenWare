import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Page Setup", exact: true });
const tab = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("tab", { name, exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });
const list = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });
const button = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("button", { name, exact: true });

async function openReport(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", "report.docx"));
	await expect(tool.getByText("report.docx", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

async function openDialog(tool: FrameLocator): Promise<void> {
	await menu(tool, "Layout").click();
	await item(tool, "Page Setup").click();
	await expect(dialog(tool)).toBeVisible();
}

test("keeps what is set in every tab until OK", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await openDialog(tool);
	await expect(tab(tool, "Margins")).toHaveAttribute("aria-selected", "true");
	await expect(box(tool, "Top")).toHaveValue("2.54");
	await expect(box(tool, "Gutter")).toHaveValue("0");
	await expectAccessible(page);
	await box(tool, "Top").fill("3");
	await dialog(tool).getByRole("radio", { name: "Landscape" }).check();

	await tab(tool, "Paper").click();
	await expect(box(tool, "Width")).toHaveValue("29.7");
	await list(tool, "Paper size").selectOption("Letter");
	await expect(box(tool, "Width")).toHaveValue("27.94");
	await expectAccessible(page);

	await tab(tool, "Layout").click();
	await expect(dialog(tool).getByRole("checkbox", { name: "Suppress endnotes" })).toBeDisabled();
	await list(tool, "Vertical alignment").selectOption("Bottom");
	await expectAccessible(page);
	await button(tool, "OK").click();
	await expect(dialog(tool)).toBeHidden();

	await openDialog(tool);
	await tab(tool, "Layout").click();
	await expect(list(tool, "Vertical alignment")).toHaveValue("Bottom");
	await tab(tool, "Paper").click();
	await expect(list(tool, "Paper size")).toHaveValue("Letter");
});

test("names the margins of facing pages and shows a problem with them", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await menu(tool, "Layout").click();
	await item(tool, "Margins").click();
	await item(tool, "Custom Margins").click();
	await list(tool, "Multiple pages").selectOption("Book fold");
	await expect(dialog(tool).getByRole("radio", { name: "Landscape" })).toBeChecked();
	await expect(list(tool, "Gutter position")).toBeDisabled();
	await box(tool, "Inside").fill("10");
	await box(tool, "Outside").fill("10");
	await button(tool, "OK").click();
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"The left and right margins are too large for the page.",
	);
});

test("opens at the paper, asks before it sets a default and goes on to the borders", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await menu(tool, "Layout").click();
	await item(tool, "Size").click();
	await item(tool, "More Paper Sizes").click();
	await expect(tab(tool, "Paper")).toHaveAttribute("aria-selected", "true");
	await button(tool, "Set As Default").click();
	const question = tool.getByRole("dialog", { name: "Set As Default" });
	await expect(question).toContainText("Do you want new documents to have these page settings?");
	await expectAccessible(page);
	await question.getByRole("button", { name: "No" }).click();
	await expect(dialog(tool)).toBeVisible();
	await button(tool, "Set As Default").click();
	await question.getByRole("button", { name: "Yes" }).click();
	await expect(dialog(tool)).toBeHidden();

	await openDialog(tool);
	await tab(tool, "Layout").click();
	await button(tool, "Borders").click();
	await expect(dialog(tool)).toBeHidden();
	await expect(tool.getByRole("tab", { name: "Page Border" })).toHaveAttribute(
		"aria-selected",
		"true",
	);
});
