import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const menu = (tool: FrameLocator, name: string) => tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const sheet = (tool: FrameLocator, page: number) => tool.locator(`[data-page="${page - 1}"]`);
const dialog = (tool: FrameLocator) =>
	tool.getByRole("dialog", { name: "Page Number Format", exact: true });

async function openNumbered(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await menu(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("press", "long.docx"));
	await expect(tool.getByText("long.docx", { exact: true })).toBeVisible();
	await menu(tool, "Insert").click();
	await item(tool, "Page Number").click();
	await item(tool, "Bottom of Page").click();
	await item(tool, "Number Centre").click();
	await expect(pages(tool)).toBeFocused();
}

async function openFormat(tool: FrameLocator): Promise<void> {
	await menu(tool, "Insert").click();
	await item(tool, "Page Number").click();
	await item(tool, "Format Page Numbers").click();
	await expect(dialog(tool)).toBeVisible();
}

test("writes page numbers in another format from a number on", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openNumbered(page, tool);
	await openFormat(tool);
	const format = dialog(tool).getByRole("combobox", { name: "Number format" });
	const start = dialog(tool).getByRole("spinbutton", { name: "Start at" });
	const style = dialog(tool).getByRole("combobox", { name: "Chapter starts with style" });
	await expect(format.locator("option:checked")).toHaveText("1, 2, 3, ...");
	await expect(
		dialog(tool).getByRole("radio", { name: "Continue from previous section" }),
	).toBeChecked();
	await expect(start).toHaveValue("");
	await expect(style).toBeDisabled();
	await expectAccessible(page);

	await dialog(tool).getByRole("checkbox", { name: "Include chapter number" }).check();
	await expect(style).toBeEnabled();
	await dialog(tool).getByRole("combobox", { name: "Use separator" }).selectOption("colon");
	await expect(dialog(tool)).toContainText("1:1, 1:A");
	await format.selectOption("i, ii, iii");
	await dialog(tool).getByRole("radio", { name: "Start at" }).check();
	await expect(start).toHaveValue("1");
	await start.fill("99999");
	await dialog(tool).getByRole("button", { name: "OK", exact: true }).click();
	await expect(dialog(tool).getByRole("alert")).toHaveText("Start at must be between 0 and 32767.");
	await expectAccessible(page);
	await start.fill("4");
	await page.keyboard.press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await expect(pages(tool)).toBeFocused();
	await expect(sheet(tool, 1)).toContainText("iv");
	await expect(tool.getByRole("status", { name: "Status" })).toHaveText("Page 1 of 5");

	await openFormat(tool);
	await expect(dialog(tool).getByRole("radio", { name: "Start at" })).toBeChecked();
	await expect(start).toHaveValue("4");
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});

test("a right-click on a page number in a footer offers its format", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openNumbered(page, tool);
	await menu(tool, "Insert").click();
	await item(tool, "Footer").click();
	await item(tool, "Edit Footer").click();
	await expect(menu(tool, "Header & Footer")).toBeVisible();
	await sheet(tool, 1).getByText("1", { exact: true }).last().click({ button: "right" });
	await item(tool, "Format Page Numbers").click();
	await expect(dialog(tool)).toBeVisible();
});
