import { type Audio, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	emptyEditor,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	importAudio,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "./support.ts";

/** Exports the project with only the track at `index` soloed, then unsolos it. */
async function exportAlone(tool: Editor, index: number): Promise<Audio> {
	await tool.run("track.solo", { track: index, on: true });
	const audio = await exported(tool);
	await tool.run("track.solo", { track: index, on: false });
	return audio;
}

test("audio.import-formats.lossless", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.flac", "tone.aiff");
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.000 to 1.000 s"]);
	expect(clipSpans(tool, 1)).toEqual(["tone, 0.000 to 1.000 s"]);
	const tone = await fixtureAudio("tone.wav");
	expectSameAudio(await exportAlone(tool, 0), tone);
	expectSameAudio(await exportAlone(tool, 1), tone);
});

test("audio.import-formats.lossy", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.mp3", "tone.ogg", "tone.opus");
	expect(trackNames(tool)).toEqual(["tone", "tone", "tone"]);
	for (const index of [0, 1, 2]) {
		const clips = waveTrack(tool, index).clips;
		expect(clips).toHaveLength(1);
		const length = (clips[0]?.end ?? 0) - (clips[0]?.start ?? 0);
		expectNear(length, 1, TOLERANCE.aboutLength, `clip ${index} length`);
		const audio = await exportAlone(tool, index);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `track ${index} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `track ${index} RMS`);
	}
});
