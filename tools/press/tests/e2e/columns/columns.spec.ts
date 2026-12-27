import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const choice = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitemradio", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Columns", exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });
const tick = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });

async function openReport(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", "report.docx"));
	await expect(tool.getByText("report.docx", { exact: true })).toBeVisible();
	await expect(pages(tool)).toBeFocused();
}

async function openSubmenu(tool: FrameLocator): Promise<void> {
	await menu(tool, "Layout").click();
	await item(tool, "Columns").click();
}

test("sets the section in columns from the Layout menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await openSubmenu(tool);
	await expect(choice(tool, "One")).toBeChecked();
	await choice(tool, "Left").click();
	await openSubmenu(tool);
	await expect(choice(tool, "Left")).toBeChecked();
	await expect(choice(tool, "One")).not.toBeChecked();
});

test("sets columns of their own widths in the Columns dialog", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openReport(page, tool);
	await openSubmenu(tool);
	await item(tool, "More Columns").click();
	await expect(tick(tool, "Line between")).toBeDisabled();
	await expect(tick(tool, "Start new column")).toBeDisabled();

	await box(tool, "Number of columns").fill("12");
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool).getByRole("alert")).toHaveText(
		"The columns are too narrow. Use fewer columns or less spacing.",
	);

	await dialog(tool).getByRole("group", { name: "Presets" }).getByLabel("Three").check();
	await expect(box(tool, "Number of columns")).toHaveValue("3");
	await expect(box(tool, "Width of column 2")).toBeDisabled();
	await tick(tool, "Equal column width").uncheck();
	await box(tool, "Width of column 1").fill("6");
	await expect(box(tool, "Width of column 2")).toHaveValue("3.71");
	await tick(tool, "Line between").check();
	await expectAccessible(page);
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();

	await openSubmenu(tool);
	await item(tool, "More Columns").click();
	await expect(box(tool, "Width of column 1")).toHaveValue("6");
	await expect(tick(tool, "Line between")).toBeChecked();
});
