import { expect, test } from "@openware/e2e";
import { peakDb } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	dialog,
	expectNear,
	exportAudio,
	openWith,
	TOLERANCE,
	type Tool,
	track,
	trackButton,
} from "./support.ts";

/** Imports `names` and opens View > Mixer. */
async function withMixer(page: Page, ...names: string[]): Promise<Tool> {
	const tool = await openWith(page, ...names);
	await choose(tool, "View", "Mixer");
	await expect(dialog(tool, "Mixer")).toBeVisible();
	return tool;
}

function strip(tool: Tool, name: string): Locator {
	return dialog(tool, "Mixer").getByRole("group", { name, exact: true });
}

test("audio.mixer.gain", async ({ page }) => {
	const tool = await withMixer(page, "tone.wav");
	await strip(tool, "tone").getByRole("slider", { name: "Gain", exact: true }).press("PageDown");
	await expect(
		track(tool, "tone").getByRole("slider", { name: "Gain", exact: true }),
	).toHaveAttribute("aria-valuetext", "-6.0 dB");
	expectNear(peakDb(await exportAudio(page, tool)), -12.04, TOLERANCE.level, "the peak");
});

test("audio.mixer.mute", async ({ page }) => {
	const tool = await withMixer(page, "tone.wav", "gap.wav");
	await button(strip(tool, "gap"), "Mute").click();
	await expect(trackButton(tool, "gap", "Mute")).toHaveAttribute("aria-pressed", "true");
});
