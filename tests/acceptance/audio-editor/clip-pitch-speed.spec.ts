import { expect, test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { Locator, Page } from "@playwright/test";
import {
	button,
	choose,
	clickAt,
	dialog,
	expectNear,
	expectSelection,
	expectSpans,
	exportAudio,
	openMenuPath,
	openWith,
	press,
	type Setting,
	setControls,
	TOLERANCE,
	type Tool,
	track,
} from "./support.ts";

/** Selects the tone clip with a double-click inside it. */
async function selectClip(page: Page, tool: Tool): Promise<void> {
	await clickAt(page, tool, { track: "tone", at: 0.5, clickCount: 2 });
	await expectSelection(tool, 0, 1);
}

/** Opens Pitch and Speed for the selected tone clip, sets `settings` and closes the dialog. */
async function setPitchAndSpeed(tool: Tool, settings: Record<string, Setting>): Promise<void> {
	await choose(tool, "Edit", "Audio Clips", "Pitch and Speed");
	const window = dialog(tool, "Pitch and Speed - tone");
	await expect(window).toBeVisible();
	await setControls(window, settings);
	await button(window, "Close").click();
	await expect(window).toBeHidden();
}

function toneClip(tool: Tool): Locator {
	return track(tool, "tone").getByRole("group", { name: "tone, 0.000 to 1.000 s", exact: true });
}

test("audio.clip-pitch-speed.pitch", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectClip(page, tool);
	await setPitchAndSpeed(tool, { Semitones: 12 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		880,
		880 * TOLERANCE.frequency,
		"middle-half frequency",
	);
});

test("audio.clip-pitch-speed.speed", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectClip(page, tool);
	await setPitchAndSpeed(tool, { "Speed (%)": 200 });
	await expectSpans(tool, "tone", ["tone, 0.000 to 0.500 s"]);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.clip-pitch-speed.keys", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectClip(page, tool);
	await press(page, tool, "Alt+ArrowUp", "Alt+ArrowUp", "Alt+ArrowUp");
	await expect(button(toneClip(tool), "Clip pitch")).toHaveText("+3");
	const audio = await exportAudio(page, tool);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		523,
		523 * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.clip-pitch-speed.render", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectClip(page, tool);
	await setPitchAndSpeed(tool, { Semitones: 12 });
	await expect(button(toneClip(tool), "Clip pitch")).toBeVisible();
	await choose(tool, "Edit", "Audio Clips", "Render Pitch and Speed");
	const audio = await exportAudio(page, tool);
	expectNear(
		zeroCrossingFrequency(audio, "middle half"),
		880,
		880 * TOLERANCE.frequency,
		"middle-half frequency",
	);
	await expect(button(track(tool, "tone"), "Clip pitch")).toHaveCount(0);
	await expect(
		await openMenuPath(tool, "Edit", "Audio Clips", "Render Pitch and Speed"),
	).toBeDisabled();
});
