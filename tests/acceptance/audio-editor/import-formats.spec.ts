import { expect, test } from "@openware/e2e";
import { type Audio, rmsDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import type { Page } from "@playwright/test";
import {
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	fixtureAudio,
	openWith,
	spans,
	TOLERANCE,
	type Tool,
	trackButton,
} from "./support.ts";

/** Exports the project with only the tone track at `index` soloed, then unsolos it. */
async function exportAlone(page: Page, tool: Tool, index: number): Promise<Audio> {
	const solo = trackButton(tool, "tone", "Solo", index);
	await solo.click();
	await expect(solo).toHaveAttribute("aria-pressed", "true");
	const audio = await exportAudio(page, tool);
	await solo.click();
	await expect(solo).not.toHaveAttribute("aria-pressed", "true");
	return audio;
}

function expectMatches(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate).toBe(expected.sampleRate);
	expect(actual.channels).toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

test("audio.import-formats.lossless", async ({ page }) => {
	const tool = await openWith(page, "tone.flac", "tone.aiff");
	await expectTracks(tool, ["tone", "tone"]);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"], 0);
	await expectSpans(tool, "tone", ["tone, 0.000 to 1.000 s"], 1);
	const tone = await fixtureAudio("tone.wav");
	expectMatches(await exportAlone(page, tool, 0), tone);
	expectMatches(await exportAlone(page, tool, 1), tone);
});

test("audio.import-formats.lossy", async ({ page }) => {
	const tool = await openWith(page, "tone.mp3", "tone.ogg", "tone.opus");
	await expectTracks(tool, ["tone", "tone", "tone"]);
	for (const index of [0, 1, 2]) {
		const clips = await spans(tool, "tone", index);
		expect(clips).toHaveLength(1);
		const length = (clips[0]?.end ?? 0) - (clips[0]?.start ?? 0);
		expectNear(length, 1, TOLERANCE.aboutLength, `clip ${index} length`);
		const audio = await exportAlone(page, tool, index);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `track ${index} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `track ${index} RMS`);
	}
});
