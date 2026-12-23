import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const word = (tool: FrameLocator, text: string) => pages(tool).getByText(text, { exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });

/** Types a word, then makes it bold, italic and underlined, each a change of its own. */
async function makeChanges(page: Page, tool: FrameLocator): Promise<void> {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await word(tool, "Plan").dblclick();
	for (const key of ["b", "i", "u"]) await page.keyboard.press(`ControlOrMeta+${key}`);
	await expect(button(tool, "Underline")).toHaveAttribute("aria-pressed", "true");
}

test("undoes several changes from the Undo list", async ({ page, openTool }) => {
	const tool = await openTool("press");
	const history = button(tool, "Undo history");
	await expect(history).toBeDisabled();
	await makeChanges(page, tool);

	await history.click();
	const list = tool.getByRole("listbox", { name: "Undo list" });
	await expect(list.getByRole("option")).toHaveText(["Underline", "Italic", "Bold", "Typing"]);
	await expectAccessible(page);
	await list.getByRole("option", { name: "Italic" }).click();
	await expect(list).toHaveCount(0);
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "true");
	await expect(button(tool, "Italic")).toHaveAttribute("aria-pressed", "false");
	await expect(pages(tool)).toBeFocused();
	await expect(button(tool, "Redo")).toHaveAccessibleDescription("Redo Italic (Ctrl+Y)");
});

test("walks the Undo list with the keyboard", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await makeChanges(page, tool);
	const history = button(tool, "Undo history");
	const list = tool.getByRole("listbox", { name: "Undo list" });
	await history.focus();
	await page.keyboard.press("Enter");
	await expect(list).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(list).toHaveCount(0);
	await expect(history).toBeFocused();

	await page.keyboard.press("Enter");
	await expect(list).toBeFocused();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await expect(list.getByRole("option", { selected: true })).toHaveText("Bold");
	await page.keyboard.press("Enter");
	await expect(button(tool, "Bold")).toHaveAttribute("aria-pressed", "false");
	await expect(word(tool, "Plan")).toBeVisible();
	await expect(pages(tool)).toBeFocused();
});

test("closes the Undo list on a press elsewhere", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await makeChanges(page, tool);
	const list = tool.getByRole("listbox", { name: "Undo list" });
	await button(tool, "Undo history").click();
	await expect(list).toBeVisible();
	await button(tool, "Undo history").click();
	await expect(list).toHaveCount(0);
	await button(tool, "Undo history").click();
	await expect(list).toBeFocused();
	await word(tool, "Plan").click();
	await expect(list).toHaveCount(0);
});

test("repeats the last change from the keyboard, the toolbar and the menu", async ({
	page,
	openTool,
}) => {
	const tool = await openTool("press");
	const redo = button(tool, "Redo");
	const item = (name: string) => tool.getByRole("menuitem", { name, exact: true });
	await expect(pages(tool)).toBeFocused();
	await expect(redo).toBeDisabled();
	await page.keyboard.type("Go ");
	await expect(redo).toHaveAccessibleDescription("Repeat Typing (Ctrl+Y)");
	await page.keyboard.press("F4");
	await expect(pages(tool)).toContainText("Go Go");
	await page.keyboard.press("Alt+Enter");
	await expect(pages(tool)).toContainText("Go Go Go");
	await redo.click();
	await expect(pages(tool)).toContainText("Go Go Go Go");

	await button(tool, "Edit").click();
	await expect(item("Redo")).toBeDisabled();
	await item("Repeat Typing").click();
	await expect(pages(tool)).toContainText("Go Go Go Go Go");
	await page.keyboard.press("Alt+Backspace");
	await expect(pages(tool)).not.toContainText("Go Go Go Go Go");
	await button(tool, "Edit").click();
	await expect(item("Undo Typing")).toBeEnabled();
	await expect(item("Repeat")).toBeDisabled();
	await item("Redo Typing").click();
	await expect(pages(tool)).toContainText("Go Go Go Go Go");
});
