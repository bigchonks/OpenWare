import { expect, test } from "@openware/e2e";
import {
	button,
	dialog,
	menuItem,
	openWith,
	setControl,
	type Tool,
	track,
	trackButton,
} from "./support.ts";

/** Gives a track's group the keyboard focus. */
async function focusTrack(tool: Tool, name: string): Promise<void> {
	await track(tool, name).focus();
	await expect(track(tool, name)).toBeFocused();
}

async function expectSelected(tool: Tool, name: string, selected: boolean): Promise<void> {
	await expect(trackButton(tool, name, name)).toHaveAttribute("aria-pressed", String(selected));
}

test("audio.track-focus.move", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await focusTrack(tool, "tone");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("ArrowDown");
	await page.keyboard.press("Enter");
	await expect(track(tool, "gap")).toBeFocused();
	await expectSelected(tool, "gap", true);
	await expectSelected(tool, "tone", false);
	await expectSelected(tool, "stereo", false);
});

test("audio.track-focus.select", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "stereo.wav", "gap.wav");
	await focusTrack(tool, "tone");
	await page.keyboard.press("Shift+ArrowDown");
	await expect(track(tool, "stereo")).toBeFocused();
	await expectSelected(tool, "tone", true);
	await expectSelected(tool, "stereo", true);
	await expectSelected(tool, "gap", false);
});

test("audio.track-focus.mute-solo", async ({ page }) => {
	const tool = await openWith(page, "tone.wav", "gap.wav");
	await focusTrack(tool, "gap");
	await page.keyboard.press("Shift+u");
	await page.keyboard.press("Shift+s");
	await expect(trackButton(tool, "gap", "Mute")).toHaveAttribute("aria-pressed", "true");
	await expect(trackButton(tool, "gap", "Solo")).toHaveAttribute("aria-pressed", "true");
});

test("audio.track-focus.gain", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await focusTrack(tool, "tone");
	await page.keyboard.press("Shift+g");
	const window = dialog(tool, "Gain");
	await expect(window).toBeVisible();
	await setControl(window, "Gain (dB)", -6);
	await button(window, "OK").click();
	await expect(window).toBeHidden();
	await expect(
		track(tool, "tone").getByRole("slider", { name: "Gain", exact: true }),
	).toHaveAttribute("aria-valuetext", "-6.0 dB");
});

test("audio.track-focus.menu", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await focusTrack(tool, "tone");
	await page.keyboard.press("Shift+m");
	await expect(menuItem(tool, "Rename Track")).toBeVisible();
	await expect(menuItem(tool, "Rename Track")).toBeFocused();
});
