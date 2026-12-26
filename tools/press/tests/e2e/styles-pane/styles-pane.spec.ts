import { expect, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const pages = (tool: FrameLocator) => tool.getByRole("textbox", { name: "Document" });
const pane = (tool: FrameLocator) => tool.getByRole("region", { name: "Styles", exact: true });
const styles = (tool: FrameLocator) => pane(tool).getByRole("listbox", { name: "List of styles" });
const style = (tool: FrameLocator, name: string) =>
	styles(tool).getByRole("option", { name, exact: true });
const box = (tool: FrameLocator) =>
	tool
		.getByRole("toolbar", { name: "Styles", exact: true })
		.getByRole("combobox", { name: "Style", exact: true });

async function openPane(page: Page, tool: FrameLocator) {
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await page.keyboard.press("ControlOrMeta+Alt+Shift+KeyS");
	await expect(pane(tool)).toBeVisible();
}

test("applies a style from the pane and clears it there", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	const button = tool.getByRole("button", { name: "Styles Pane", exact: true });
	await expect(button).toHaveAttribute("aria-pressed", "true");
	await expect(style(tool, "Normal")).toHaveAttribute("aria-selected", "true");
	await expect(styles(tool).getByRole("option").first()).toHaveAccessibleName("Clear All");

	await style(tool, "Heading 2").click();
	await expect(box(tool)).toHaveValue("Heading 2");
	await expect(style(tool, "Heading 2")).toHaveAttribute("aria-selected", "true");
	await expect(pages(tool)).toBeFocused();
	await style(tool, "Clear All").click();
	await expect(box(tool)).toHaveValue("Normal");

	await styles(tool).focus();
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(box(tool)).toHaveValue("Heading 1");

	await button.click();
	await expect(pane(tool)).toBeHidden();
});

test("selects every instance from a style's menu", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	const menu = tool.getByRole("menu", { name: "Normal", exact: true });
	await style(tool, "Normal").click({ button: "right" });
	await expect(menu.getByRole("menuitem")).toHaveText([
		"Update Normal to Match Selection",
		"Modify",
		"Select All 1 Instances",
		"Rename",
		"Delete Normal",
		"Remove from Styles Gallery",
	]);
	await menu.getByRole("menuitem", { name: "Select All 1 Instances" }).click();
	await expect(menu).toBeHidden();
	await tool.getByRole("button", { name: "Format", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Styles", exact: true }).click();
	const gallery = tool.getByRole("menu", { name: "Styles", exact: true });
	await gallery
		.getByRole("menuitemradio", { name: "Normal", exact: true })
		.click({ button: "right" });
	await menu.getByRole("menuitem", { name: "Select All 1 Instances" }).click();
	await expect(gallery).toBeHidden();
	await page.keyboard.type("New");
	await expect(pages(tool)).toContainText("New");
	await expect(pages(tool)).not.toContainText("Plan");
});

test("lists the styles as Style Pane Options has them", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await openPane(page, tool);
	const preview = pane(tool).getByRole("checkbox", { name: "Show Preview" });
	await preview.check();
	await expect(preview).toBeChecked();
	await pane(tool).getByRole("checkbox", { name: "Disable Linked Styles" }).check();

	await pane(tool).getByRole("button", { name: "Style Pane Options" }).click();
	const dialog = tool.getByRole("dialog", { name: "Style Pane Options" });
	const shown = dialog.getByRole("combobox", { name: "Select styles to show" });
	await expect(shown).toHaveValue("Recommended");
	await expect(dialog.getByRole("combobox", { name: "Select how list is sorted" })).toHaveValue(
		"As Recommended",
	);
	await expect(
		dialog.getByRole("checkbox", { name: "Show next heading when previous level is used" }),
	).toBeChecked();
	await shown.selectOption("In use");
	await dialog.getByRole("button", { name: "OK" }).click();
	await expect(dialog).toBeHidden();
	await expect(styles(tool).getByRole("option")).toHaveCount(2);
	await expect(style(tool, "Normal")).toBeVisible();
});

test("applies styles by name from Apply Styles", async ({ page, openTool }) => {
	const tool = await openTool("press");
	await expect(pages(tool)).toBeFocused();
	await page.keyboard.type("Plan");
	await page.keyboard.press("ControlOrMeta+Shift+KeyS");
	const dialog = tool.getByRole("dialog", { name: "Apply Styles" });
	const name = dialog.getByRole("combobox", { name: "Style Name" });
	await expect(name).toBeFocused();
	await expect(name).toHaveValue("Normal");
	await expect(dialog.getByRole("button", { name: "Reapply" })).toBeEnabled();
	await page.keyboard.type("Titl");
	await expect(name).toHaveValue("Title");
	await expect(dialog.getByRole("button", { name: "Apply", exact: true })).toBeEnabled();
	await page.keyboard.press("Enter");
	await expect(box(tool)).toHaveValue("Title");
	await expect(name).toBeFocused();
	await expect(dialog.getByRole("button", { name: "Reapply" })).toBeEnabled();

	await dialog.getByRole("checkbox", { name: "AutoComplete style names" }).uncheck();
	await name.fill("Fancy");
	await page.keyboard.press("Enter");
	await expect(dialog.getByRole("alert")).toHaveText("There is no style named Fancy.");

	await pages(tool).click();
	await page.keyboard.press("ControlOrMeta+Alt+Digit1");
	await expect(name).toHaveValue("Heading 1");
	await dialog.getByRole("button", { name: "Styles", exact: true }).click();
	await expect(pane(tool)).toBeVisible();
	await dialog.getByRole("button", { name: "Close", exact: true }).click();
	await expect(dialog).toBeHidden();
});
