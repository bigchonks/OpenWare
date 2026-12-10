import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

const menuButton = (tool: FrameLocator, name: string) =>
	tool.getByRole("button", { name, exact: true });
const item = (tool: FrameLocator, name: string) =>
	tool.getByRole("menuitem", { name, exact: true });

async function openWithTone(page: Page): Promise<FrameLocator> {
	const tool = await openTool(page, "audio-editor");
	await menuButton(tool, "File").click();
	await item(tool, "Import").click();
	const [chooser] = await Promise.all([
		page.waitForEvent("filechooser"),
		item(tool, "Audio").click(),
	]);
	await chooser.setFiles(fixtureFile("audio-editor", "tone.wav"));
	await expect(tool.getByRole("group", { name: "tone", exact: true })).toBeVisible();
	return tool;
}

async function showExtraMenus(tool: FrameLocator): Promise<void> {
	await menuButton(tool, "View").click();
	await item(tool, "Extra Menus").click();
}

test("View > Extra Menus shows the Extra menu before Help with its submenus in order", async ({
	page,
}) => {
	const tool = await openTool(page, "audio-editor");
	const menuBar = tool.getByRole("navigation", { name: "Menu bar" });
	await expect(menuButton(tool, "Extra")).toHaveCount(0);
	await showExtraMenus(tool);
	const names = await menuBar.getByRole("button").allTextContents();
	expect(names.slice(-2)).toEqual(["Extra", "Help"]);
	await menuButton(tool, "Extra").click();
	const extra = tool.getByRole("menu", { name: "Extra", exact: true });
	await expect(extra.getByRole("menuitem")).toHaveText([
		"Transport",
		"Tools",
		"Mixer",
		"Edit",
		"Play-at-Speed",
		"Seek",
		"Selection",
		"Focus",
		"Cursor",
		"Track",
		"Export",
		/^Enable Full Screen/,
	]);
	await page.keyboard.press("Escape");
	await menuButton(tool, "View").click();
	await expect(item(tool, "Extra Menus")).toHaveAttribute("data-checked", "true");
	await item(tool, "Extra Menus").click();
	await expect(menuButton(tool, "Extra")).toHaveCount(0);
});

test("Extra > Export > Export as FLAC opens Export Audio with FLAC chosen", async ({ page }) => {
	const tool = await openWithTone(page);
	await showExtraMenus(tool);
	await menuButton(tool, "Extra").click();
	await item(tool, "Export").click();
	await item(tool, "Export as FLAC").click();
	const dialog = tool.getByRole("dialog", { name: "Export Audio", exact: true });
	await expect(dialog.getByRole("combobox", { name: "Format" })).toHaveValue("flac");
	await expect(dialog.getByRole("textbox", { name: "File name" })).toHaveValue("tone.flac");
});

test("Extra > Mixer steps the Playback volume and adjusts it in a dialog", async ({ page }) => {
	const tool = await openWithTone(page);
	const volume = tool.getByRole("slider", { name: "Playback volume", exact: true });
	await expect(volume).toHaveValue("100");
	await showExtraMenus(tool);
	await menuButton(tool, "Extra").click();
	await item(tool, "Mixer").click();
	await item(tool, "Decrease Playback Volume").click();
	await expect(volume).toHaveValue("90");
	await menuButton(tool, "Extra").click();
	await item(tool, "Mixer").click();
	await item(tool, "Adjust Playback Volume").click();
	const dialog = tool.getByRole("dialog", { name: "Adjust Playback Volume", exact: true });
	await dialog.getByRole("slider", { name: "Playback volume" }).fill("40");
	await dialog.getByRole("button", { name: "Cancel" }).click();
	await expect(volume).toHaveValue("90");
});
