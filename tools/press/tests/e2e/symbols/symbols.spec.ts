import { expect, expectAccessible, test } from "@openware/e2e";
import type { FrameLocator } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const dialogOf = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Symbol", exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openSymbols(tool: FrameLocator): Promise<void> {
	await tool.getByRole("button", { name: "Insert", exact: true }).first().click();
	await item(tool, "Symbol").click();
	await expect(item(tool, "More Symbols")).toBeVisible();
}

test("inserts a recent symbol from the Insert menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Price ");
	await openSymbols(tool);
	await expectAccessible(page);
	await item(tool, "Euro Sign").click();
	await expect(pages(tool)).toContainText("Price €");
	await expect(pages(tool)).toBeFocused();
});

test("inserts symbols from the dialog, which stays open", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await openSymbols(tool);
	await item(tool, "More Symbols").click();
	const dialog = dialogOf(tool);
	const code = dialog.getByRole("textbox", { name: "Character code" });
	const symbols = dialog.getByRole("listbox", { name: "Symbols", exact: true });
	const subset = dialog.getByRole("combobox", { name: "Subset" });
	await expect(code).toBeFocused();
	await expect(code).toHaveValue("20AC");
	await expect(subset).toHaveValue("Currency Symbols");
	const euro = symbols.getByRole("option", { name: "Euro Sign", exact: true });
	await expect(euro).toHaveAttribute("aria-selected", "true");
	await expect(euro).toBeInViewport();

	await dialog.getByRole("combobox", { name: "Font" }).selectOption("Lato");
	await subset.selectOption("Mathematical Operators");
	await expect(symbols.getByRole("option", { selected: true })).toBeInViewport();
	await symbols.getByRole("option", { name: "Infinity", exact: true }).dblclick();
	await expect(pages(tool)).toContainText("∞");
	await expect(dialog.getByRole("button", { name: "Close" })).toBeVisible();
	const recent = dialog.getByRole("listbox", { name: "Recently used symbols" });
	await expect(recent.getByRole("option").first()).toHaveAccessibleName("Infinity");
	await expectAccessible(page);

	await dialog.getByRole("combobox", { name: "from" }).selectOption("ASCII (decimal)");
	await code.fill("177");
	await code.press("Enter");
	await expect(pages(tool)).toContainText("∞±");
	await dialog.getByRole("combobox", { name: "from" }).selectOption("Unicode (hex)");
	await expect(code).toHaveValue("00B1");
	await code.fill("110000");
	await dialog.getByRole("button", { name: "Insert" }).click();
	await expect(dialog.getByRole("alert")).toHaveText("There is no character with the code 110000.");
	await expect(code).toBeFocused();
	await page.keyboard.press("Escape");
	await expect(dialog).toBeHidden();
	await expect(pages(tool)).toBeFocused();
});

test("inserts special characters from their tab and by their keys", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.press("ControlOrMeta+Alt+r");
	await page.keyboard.press("ControlOrMeta+Alt+t");
	await page.keyboard.press("ControlOrMeta+Alt+.");
	await page.keyboard.press("ControlOrMeta+Shift+Space");
	await expect(pages(tool)).toContainText("®™…");
	await openSymbols(tool);
	await item(tool, "More Symbols").click();
	const dialog = dialogOf(tool);
	await dialog.getByRole("tab", { name: "Special Characters" }).click();
	const list = dialog.getByRole("listbox", { name: "Character" });
	await expect(list.getByRole("option")).toHaveCount(20);
	await expectAccessible(page);
	await list.getByRole("option", { name: "Section", exact: true }).dblclick();
	await list.press("ArrowDown");
	await dialog.getByRole("button", { name: "Insert" }).click();
	await expect(pages(tool)).toContainText("§¶");
	await dialog.getByRole("button", { name: "Close" }).click();
	await expect(dialog).toBeHidden();
});
