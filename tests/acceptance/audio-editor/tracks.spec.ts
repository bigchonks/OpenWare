import { expect, test } from "@openware/e2e";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	chooseFromTrackMenu,
	dialog,
	drag,
	expectTracks,
	menuItem,
	openEditor,
	openWith,
	type Tool,
	track,
	trackArea,
	trackButton,
} from "./support.ts";

async function box(
	locator: Locator,
): Promise<{ x: number; y: number; width: number; height: number }> {
	const found = await locator.boundingBox();
	if (found === null) throw new Error(`${locator} is not visible`);
	return found;
}

/** Expects a track's name button to read as pressed while the track is selected, and not otherwise. */
async function expectSelected(tool: Tool, name: string, selected: boolean): Promise<void> {
	await expect(trackButton(tool, name, name)).toHaveAttribute("aria-pressed", String(selected));
}

/** Expects a track's Track menu to offer Swap Stereo Channels, which belongs to stereo tracks. */
async function expectStereo(page: Page, tool: Tool, name: string): Promise<void> {
	await trackButton(tool, name, "Track menu").click();
	await expect(menuItem(tool, "Swap Stereo Channels")).toBeVisible();
	await page.keyboard.press("Escape");
}

test("audio.tracks.add", async ({ page }) => {
	const tool = await openEditor(page);
	await choose(tool, "Tracks", "Add New", "Mono Track");
	await choose(tool, "Tracks", "Add New", "Mono Track");
	await expectTracks(tool, ["Audio 1", "Audio 2"]);
	await expectSelected(tool, "Audio 1", false);
	await expectSelected(tool, "Audio 2", true);
});

test("audio.tracks.rename", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFromTrackMenu(tool, "tone", ["Rename Track"]);
	const window = dialog(tool, "Set Track Name");
	await window.getByRole("textbox", { name: "Track name", exact: true }).fill("Lead");
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await expectTracks(tool, ["Lead"]);
	await expect(trackButton(tool, "Lead", "Lead")).toBeVisible();
});

test("audio.tracks.move", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await chooseFromTrackMenu(tool, "gap", ["Move Track to Top"]);
	await expectTracks(tool, ["gap", "tone", "stereo"]);
	await chooseFromTrackMenu(tool, "gap", ["Move Track Down"]);
	await expectTracks(tool, ["tone", "gap", "stereo"]);
});

test("audio.tracks.drag", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	const handle = await box(trackButton(tool, "gap", "gap"));
	const tone = await box(track(tool, "tone"));
	const from = { x: handle.x + handle.width / 2, y: handle.y + handle.height / 2 };
	await drag(page, from, { x: from.x, y: tone.y + 2 });
	await expectTracks(tool, ["gap", "tone", "stereo"]);
});

test("audio.tracks.remove", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await trackButton(tool, "tone", "tone").click();
	await trackButton(tool, "gap", "gap").click({ modifiers: ["ControlOrMeta"] });
	await expectSelected(tool, "tone", true);
	await expectSelected(tool, "gap", true);
	await choose(tool, "Tracks", "Remove Tracks");
	await expectTracks(tool, ["stereo"]);
	await trackButton(tool, "stereo", "Delete track").click();
	await expectTracks(tool, []);
	await expect(button(tool, "Import audio")).toBeVisible();
});

test("audio.tracks.empty-area", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	const area = await box(trackArea(tool));
	const last = await box(track(tool, "tone"));
	const below = (last.y + last.height + area.y + area.height) / 2;
	await page.mouse.click(area.x + area.width / 2, below, { button: "right" });
	await menuItem(tool, "Add Stereo Track").click();
	await expectTracks(tool, ["tone", "Audio 1"]);
	await expectStereo(page, tool, "Audio 1");
});
