import { expect, test } from "@openware/e2e";
import { choose, dialog, openEditor } from "./support.ts";

test("audio.help.shortcuts", async ({ page }) => {
	const tool = await openEditor(page);
	await choose(tool, "Help", "Keyboard Shortcuts");
	const window = dialog(tool, "Keyboard Shortcuts");
	await expect(window).toBeVisible();
	await window.getByRole("searchbox").or(window.getByRole("textbox")).first().fill("Trim");
	await expect(window).toContainText(/Trim Audio\s*Ctrl\+T/);
});

test("audio.help.about", async ({ page }) => {
	const tool = await openEditor(page);
	await choose(tool, "Help", "About");
	const window = dialog(tool, "About");
	await expect(window).toBeVisible();
	await expect(window).toContainText(/audio editor/i);
	await expect(window).toContainText(/\d+\.\d+/);
});
