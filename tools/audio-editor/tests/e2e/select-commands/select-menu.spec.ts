import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function choose(tool: FrameLocator, menu: string, ...items: string[]) {
	await tool.getByRole("button", { name: menu, exact: true }).click();
	for (const name of items) await tool.getByRole("menuitem", { name, exact: true }).click();
}

async function expectSelection(tool: FrameLocator, start: string, end: string) {
	await expect(tool.getByRole("textbox", { name: "Selection start", exact: true })).toHaveValue(
		start,
	);
	await expect(tool.getByRole("textbox", { name: "Selection end", exact: true })).toHaveValue(end);
}

async function press(tool: FrameLocator, page: Page, ...keys: string[]) {
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	for (const key of keys) await page.keyboard.press(key);
}

test("the Select menu selects by clip, region and stored cursor position", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await choose(tool, "File", "Import", "Audio");
	await (await chooser).setFiles(fixtureFile("audio-editor", "gap.wav"));
	await press(tool, page, "ControlOrMeta+a");
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await press(tool, page, "Alt+Period");
	await expectSelection(tool, "00:00:02.500", "00:00:03.000");
	await choose(tool, "Select", "Store Cursor Position");
	await choose(tool, "Select", "Audio Clips", "Previous Clip");
	await expectSelection(tool, "00:00:00.000", "00:00:00.500");
	await choose(tool, "Select", "Audio Clips", "Cursor to Next Clip Boundary");
	await expectSelection(tool, "00:00:00.000", "00:00:02.500");
	await choose(tool, "Select", "Cursor to Stored Cursor Position");
	await expectSelection(tool, "00:00:02.500", "00:00:02.500");
	await choose(tool, "Select", "Region", "Track Start to End");
	await expectSelection(tool, "00:00:00.000", "00:00:03.000");
	await tool.getByRole("button", { name: "Select", exact: true }).click();
	await tool.getByRole("menuitem", { name: "Tracks", exact: true }).click();
	await expect(tool.getByRole("menuitem", { name: "In All Sync-Locked Tracks" })).toBeDisabled();
});
