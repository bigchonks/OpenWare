import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectSelection,
	expectTracks,
	openEditor,
	openWith,
	press,
	setControl,
	setCursor,
	type Tool,
} from "./support.ts";

/** Opens Edit > Preferences on the page `name` and returns the dialog and the page's panel. */
async function openPreferences(
	tool: Tool,
	name: string,
): Promise<{ window: Locator; panel: Locator }> {
	await choose(tool, "Edit", "Preferences");
	const window = dialog(tool, "Preferences");
	await window
		.getByRole("tablist", { name: "Pages", exact: true })
		.getByRole("tab", { name, exact: true })
		.click();
	const panel = window.getByRole("tabpanel", { name, exact: true });
	await expect(panel).toBeVisible();
	return { window, panel };
}

/** Loads the tool's page again, as a reload does, and returns its new frame. */
const reload = (page: Page): Promise<Tool> => openEditor(page);

async function setTrackName(tool: Tool, name: string): Promise<void> {
	const { window, panel } = await openPreferences(tool, "Tracks");
	await setControl(panel, "Default audio track name", name);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
}

test("audio.preferences.track-name", async ({ page }) => {
	const tool = await openEditor(page);
	await setTrackName(tool, "Voice");
	await choose(tool, "Tracks", "Add New", "Mono Track");
	await expectTracks(tool, ["Voice 1"]);
});

test("audio.preferences.seek", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await setCursor(page, tool, { track: "gap", at: 0 });
	const { window, panel } = await openPreferences(tool, "Playback");
	await setControl(panel, "Short seek period", 2);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await press(page, tool, ".");
	await expectSelection(tool, 2, 2);
});

test("audio.preferences.kept", async ({ page }) => {
	await setTrackName(await openEditor(page), "Voice");
	const tool = await reload(page);
	const { window, panel } = await openPreferences(tool, "Tracks");
	const field = panel.getByRole("textbox", { name: "Default audio track name", exact: true });
	await expect(field).toHaveValue("Voice");
	await field.fill("Lead");
	await button(window, "Cancel").click();
	await expect(window).toBeHidden();
	await choose(tool, "Tracks", "Add New", "Mono Track");
	await expectTracks(tool, ["Voice 1"]);
});
