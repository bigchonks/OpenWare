import { type Audio, rmsDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	type App,
	expect,
	expectNear,
	expectSpans,
	expectTracks,
	exportAudio,
	fixtureAudio,
	importEach,
	spans,
	TOLERANCE,
	test,
	trackButton,
} from "./support.ts";

/** Exports the project with only the tone track at `index` soloed, then unsolos it. */
async function exportAlone(app: App, index: number): Promise<Audio> {
	const solo = trackButton(app, "tone", "Solo", index);
	await solo.click();
	await expect.poll(() => solo.isPressed()).toBe(true);
	const audio = await exportAudio(app);
	await solo.click();
	await expect.poll(() => solo.isPressed()).toBe(false);
	return audio;
}

/** Expects two decoded files to hold the same samples at the same rate. */
function expectMatches(actual: Audio, expected: Audio): void {
	expect(actual.sampleRate).toBe(expected.sampleRate);
	expect(actual.channels).toHaveLength(expected.channels.length);
	for (const [i, samples] of expected.channels.entries()) {
		const same = sameSamples(actual.channels[i] ?? new Float32Array(), samples);
		expect(same, `channel ${i} matches sample for sample`).toBe(true);
	}
}

test("audio.import-formats.lossless", async ({ app }) => {
	await importEach(app, "tone.flac", "tone.aiff");
	await expectTracks(app, ["tone", "tone"]);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"], 0);
	await expectSpans(app, "tone", ["tone, 0.000 to 1.000 s"], 1);
	const tone = await fixtureAudio("tone.wav");
	expectMatches(await exportAlone(app, 0), tone);
	expectMatches(await exportAlone(app, 1), tone);
});

test("audio.import-formats.lossy", async ({ app }) => {
	await importEach(app, "tone.mp3", "tone.ogg", "tone.opus");
	await expectTracks(app, ["tone", "tone", "tone"]);
	for (const index of [0, 1, 2]) {
		const clips = await spans(app, "tone", index);
		expect(clips).toHaveLength(1);
		const length = (clips[0]?.end ?? 0) - (clips[0]?.start ?? 0);
		expectNear(length, 1, TOLERANCE.aboutLength, `clip ${index} length`);
		const audio = await exportAlone(app, index);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `track ${index} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `track ${index} RMS`);
	}
});
