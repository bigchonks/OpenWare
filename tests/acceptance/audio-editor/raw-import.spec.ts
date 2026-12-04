import { expect, test } from "@openware/e2e";
import { lengthSeconds, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	button,
	chooseFilesFromMenu,
	dialog,
	expectNear,
	expectTracks,
	exportAudio,
	fixtureAudio,
	openEditor,
	setControls,
	TOLERANCE,
	type Tool,
} from "./support.ts";

/** Imports tone.raw as mono signed 16-bit little-endian PCM at `sampleRate`. */
async function importRaw(page: Page, sampleRate: number): Promise<Tool> {
	const tool = await openEditor(page);
	await chooseFilesFromMenu(page, tool, ["tone.raw"], ["File", "Import", "Raw Data"]);
	const window = dialog(tool, "Import Raw Data");
	await expect(window).toBeVisible();
	await setControls(window, {
		Encoding: "Signed 16-bit PCM",
		"Byte order": "Little-endian",
		Channels: "1 Channel (Mono)",
		"Sample rate (Hz)": sampleRate,
	});
	await button(window, "Import").click();
	await expect(window).toBeHidden();
	await expectTracks(tool, ["tone"]);
	return tool;
}

test("audio.raw-import.pcm", async ({ page }) => {
	const tool = await importRaw(page, 44100);
	const audio = await exportAudio(page, tool);
	const tone = await fixtureAudio("tone.wav");
	expect(audio.channels).toHaveLength(tone.channels.length);
	expect(audio.sampleRate).toBe(tone.sampleRate);
	expect(sameSamples(audio.channels[0] as Float32Array, tone.channels[0] as Float32Array)).toBe(
		true,
	);
});

test("audio.raw-import.rate", async ({ page }) => {
	const tool = await importRaw(page, 22050);
	const audio = await exportAudio(page, tool, { sampleRate: "44100 Hz" });
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.aboutFrequency, "frequency");
});
