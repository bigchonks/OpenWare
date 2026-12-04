import { expect, test } from "@openware/e2e";
import { rmsDb } from "@openware/e2e/audio";
import type { Locator } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	openEditor,
	openWith,
	press,
	selectAll,
	TOLERANCE,
	type Tool,
} from "./support.ts";

/** Opens Edit > Preferences on the Shortcuts page and returns the dialog and the page's panel. */
async function openShortcuts(tool: Tool): Promise<{ window: Locator; panel: Locator }> {
	await choose(tool, "Edit", "Preferences");
	const window = dialog(tool, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages", exact: true })
		.getByRole("tab", { name: "Shortcuts", exact: true })
		.click();
	const panel = window.getByRole("tabpanel", { name: "Shortcuts", exact: true });
	await expect(panel).toBeVisible();
	return { window, panel };
}

/** A command in the Commands list by its option name, such as "Edit > Cut, Ctrl+X" or "Edit > Cut". */
function command(panel: Locator, name: string): Locator {
	return panel
		.getByRole("listbox", { name: "Commands", exact: true })
		.getByRole("option", { name, exact: true });
}

/** Searches the Commands list for `name` and chooses that command, whatever its key. */
async function chooseCommand(panel: Locator, name: string): Promise<void> {
	await panel.getByRole("textbox", { name: "Search", exact: true }).fill(name);
	await panel
		.getByRole("listbox", { name: "Commands", exact: true })
		.getByRole("option", { name: new RegExp(`(^| > )${name}(, .+)?$`) })
		.first()
		.click();
}

async function setShortcut(panel: Locator, name: string, keys: string): Promise<void> {
	await chooseCommand(panel, name);
	await panel.getByRole("textbox", { name: "Shortcut", exact: true }).press(keys);
	await button(panel, "Set").click();
}

/** Gives Fade In the shortcut Ctrl+X and confirms moving it from Cut. */
async function moveCutKeyToFadeIn(tool: Tool, panel: Locator): Promise<void> {
	await setShortcut(panel, "Fade In", "ControlOrMeta+X");
	const question = dialog(tool, "Shortcut in use");
	await button(question, "OK").click();
	await expect(question).toBeHidden();
}

/** Expects the Commands list to show `listed`, and not `absent` when given, when searched for `search`. */
async function expectListed(
	panel: Locator,
	search: string,
	{ listed, absent }: { listed: string; absent?: string },
): Promise<void> {
	await panel.getByRole("textbox", { name: "Search", exact: true }).fill(search);
	await expect(command(panel, listed).first()).toBeVisible();
	if (absent !== undefined) await expect(command(panel, absent)).toHaveCount(0);
}

test("audio.shortcuts.set", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	const { window, panel } = await openShortcuts(tool);
	await setShortcut(panel, "Fade In", "ControlOrMeta+Alt+F");
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await press(page, tool, "ControlOrMeta+Alt+F");
	const audio = await exportAudio(page, tool);
	expect(audio.channels[0]?.[0]).toBe(0);
	expectNear(rmsDb(audio, "first 10 %"), -33.8, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -9.5, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.shortcuts.conflict", async ({ page }) => {
	const tool = await openEditor(page);
	const { panel } = await openShortcuts(tool);
	await moveCutKeyToFadeIn(tool, panel);
	await expectListed(panel, "Fade In", { listed: "Effect > Fading > Fade In, Ctrl+X" });
	await expectListed(panel, "Cut", { listed: "Edit > Cut", absent: "Edit > Cut, Ctrl+X" });
});

test("audio.shortcuts.defaults", async ({ page }) => {
	const tool = await openEditor(page);
	const given = await openShortcuts(tool);
	await moveCutKeyToFadeIn(tool, given.panel);
	await button(given.window, "OK").click();
	await expect(given.window).toBeHidden();

	const { window, panel } = await openShortcuts(tool);
	await button(panel, "Defaults").click();
	await button(window, "OK").click();
	await expect(window).toBeHidden();

	const after = await openShortcuts(tool);
	await expectListed(after.panel, "Cut", { listed: "Edit > Cut, Ctrl+X" });
	await expectListed(after.panel, "Fade In", {
		listed: "Effect > Fading > Fade In",
		absent: "Effect > Fading > Fade In, Ctrl+X",
	});
});
