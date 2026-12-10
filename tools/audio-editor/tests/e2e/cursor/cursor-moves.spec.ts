import { expect, fixtureFile, openTool, test } from "@openware/e2e";
import type { FrameLocator, Page } from "@playwright/test";

async function choose(tool: FrameLocator, menu: string, ...items: string[]) {
	await tool.getByRole("button", { name: menu, exact: true }).click();
	for (const name of items) await tool.getByRole("menuitem", { name, exact: true }).click();
}

async function expectCursor(tool: FrameLocator, time: string) {
	await expect(tool.getByRole("textbox", { name: "Selection start", exact: true })).toHaveValue(
		time,
	);
	await expect(tool.getByRole("textbox", { name: "Selection end", exact: true })).toHaveValue(time);
}

async function press(tool: FrameLocator, page: Page, ...keys: string[]) {
	await tool.getByRole("status", { name: "Status", exact: true }).click();
	for (const key of keys) await page.keyboard.press(key);
}

test("the keys and Transport > Cursor to move the cursor", async ({ page }) => {
	const tool = await openTool(page, "audio-editor");
	const chooser = page.waitForEvent("filechooser");
	await choose(tool, "File", "Import", "Audio");
	await (await chooser).setFiles(fixtureFile("audio-editor", "gap.wav"));
	await press(tool, page, "ControlOrMeta+a");
	await choose(tool, "Edit", "Audio Clips", "Detach at Silences");
	await choose(tool, "Transport", "Cursor to", "Selection End");
	await expectCursor(tool, "00:00:03.000");
	await choose(tool, "Transport", "Cursor to", "Previous Clip Boundary");
	await expectCursor(tool, "00:00:02.500");
	await press(tool, page, "Shift+Comma");
	await expectCursor(tool, "00:00:00.000");
	await press(tool, page, "Period", "ArrowRight");
	await expect(tool.getByRole("textbox", { name: "Selection start" })).not.toHaveValue(/01\.000/);
	await press(tool, page, "k");
	await expectCursor(tool, "00:00:03.000");
	await press(tool, page, "j", "Shift+End", "ArrowRight");
	await expectCursor(tool, "00:00:03.000");
	await press(tool, page, "Shift+Home", "ArrowLeft");
	await expectCursor(tool, "00:00:00.000");
	// In a menu the arrows move among its items and leave the cursor where it is.
	await tool.getByRole("button", { name: "Transport", exact: true }).click();
	await page.keyboard.press("ArrowRight");
	await expect(tool.getByRole("menuitem", { name: "Play/Stop", exact: true })).toBeVisible();
	await expectCursor(tool, "00:00:00.000");
});
