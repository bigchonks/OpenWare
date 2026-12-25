import { expect, expectAccessible, fixtureFile, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const title = (tool: FrameLocator) =>
	tool
		.getByRole("region", { name: "Slide editor" })
		.getByRole("group", { name: "Title 1", exact: true });
const button = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });
const dialog = (tool: FrameLocator) => tool.getByRole("dialog", { name: "Font", exact: true });
const box = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("checkbox", { name, exact: true });
const number = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("spinbutton", { name, exact: true });
const list = (tool: FrameLocator, name: string) =>
	dialog(tool).getByRole("combobox", { name, exact: true });

/** Opens deck.pptx, whose first slide's title is Quarterly review. */
async function openDeck(page: Page, tool: FrameLocator): Promise<void> {
	const chooser = page.waitForEvent("filechooser");
	await button(tool, "File").click();
	await item(tool, "Open").click();
	await (await chooser).setFiles(fixtureFile("slides", "deck.pptx"));
	await expect(title(tool)).toHaveText("Quarterly review");
}

async function openFont(tool: FrameLocator): Promise<void> {
	await button(tool, "Format").click();
	await item(tool, "Font").click();
	await expect(dialog(tool)).toBeVisible();
}

test("underlines and shapes the title from the Font dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await button(tool, "Format").click();
	await expect(item(tool, "Font")).toBeDisabled();
	await page.keyboard.press("Escape");
	await title(tool).locator("p").click();
	await page.keyboard.press("Escape");

	await openFont(tool);
	await expect(list(tool, "Latin text font")).toBeFocused();
	await expect(button(tool, "Underline colour")).toBeDisabled();
	await list(tool, "Underline style").selectOption("Double line");
	await dialog(tool).getByRole("button", { name: "Underline colour", exact: true }).click();
	await expectAccessible(page);
	await item(tool, "Accent 2").click();
	await box(tool, "Superscript").check();
	await expect(number(tool, "Offset")).toHaveValue("30");
	await box(tool, "Subscript").check();
	await expect(box(tool, "Superscript")).not.toBeChecked();
	await expect(number(tool, "Offset")).toHaveValue("-25");
	await box(tool, "Subscript").uncheck();
	await expect(number(tool, "Offset")).toBeDisabled();
	await box(tool, "Small Caps").check();
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool)).toBeHidden();
	const run = title(tool).locator("p > span").first();
	await expect(run).toHaveCSS("text-decoration-style", "double");
	await expect(run).toHaveCSS("text-transform", "uppercase");
	await expect(title(tool)).toHaveText("Quarterly review");

	await openFont(tool);
	await expect(list(tool, "Underline style")).toHaveValue("Double line");
	await expect(box(tool, "Small Caps")).toBeChecked();
	await page.keyboard.press("Escape");
	await expect(dialog(tool)).toBeHidden();
});

test("spaces the title's characters from the menu and the dialog", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await title(tool).locator("p").click();
	await page.keyboard.press("Escape");
	const run = title(tool).locator("p > span").first();
	await button(tool, "Format").click();
	await item(tool, "Character Spacing").click();
	await tool.getByRole("menuitemradio", { name: "Loose", exact: true }).click();
	await expect(run).toHaveCSS("letter-spacing", "3px");

	await button(tool, "Format").click();
	await item(tool, "Character Spacing").click();
	await item(tool, "More Spacing").click();
	await expect(list(tool, "Spacing")).toHaveValue("Expanded");
	await expect(number(tool, "By")).toHaveValue("3");
	await expectAccessible(page);
	await list(tool, "Spacing").selectOption("Condensed");
	await number(tool, "By").fill("2000");
	await dialog(tool).getByRole("button", { name: "OK" }).click();
	await expect(dialog(tool).getByRole("alert")).toHaveText("By must be from 0 to 1584 pt.");
	await number(tool, "By").fill("1.5");
	await page.keyboard.press("Enter");
	await expect(dialog(tool)).toBeHidden();
	await expect(run).toHaveCSS("letter-spacing", "-1.5px");
});

test("raises and lowers the selected text with the keys", async ({ page, openTool }) => {
	const tool = await openTool("slides");
	await openDeck(page, tool);
	await title(tool).locator("p").click();
	await page.keyboard.press("End");
	await page.keyboard.press("Shift+ArrowLeft");
	const checked = async (name: string, isChecked: boolean) => {
		await button(tool, "Format").click();
		await item(tool, "Text").click();
		const entry = tool.getByRole("menuitemcheckbox", { name, exact: true });
		await expect(entry).toBeChecked({ checked: isChecked });
		await page.keyboard.press("Escape");
		await page.keyboard.press("Escape");
		await title(tool).locator("p").click();
		await page.keyboard.press("End");
		await page.keyboard.press("Shift+ArrowLeft");
	};
	await page.keyboard.press("Control+Shift+=");
	await checked("Superscript", true);
	await page.keyboard.press("Control+=");
	await checked("Superscript", false);
	await checked("Subscript", true);
	await page.keyboard.press("Control+Shift+-");
	await checked("Subscript", false);
	await expect(title(tool)).toHaveText("Quarterly review");
});
