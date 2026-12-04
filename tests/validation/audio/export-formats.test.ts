import { lengthSeconds, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioSaveOptions } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	TOLERANCE,
} from "./support.ts";

const LOSSY: { options: AudioSaveOptions; decoded: string }[] = [
	{ options: { format: "mp3", bitrateMode: "constant", bitrate: 128 }, decoded: "mp3" },
	{ options: { format: "ogg" }, decoded: "ogg-vorbis" },
	{ options: { format: "opus" }, decoded: "ogg-opus" },
];

test("audio.export-formats.flac", async () => {
	const tool = await openEditor("tone.wav");
	const audio = await exported(tool, { format: "flac" });
	expect(audio.format).toBe("flac");
	expectSameAudio(audio, await fixtureAudio("tone.wav"));
});

test("audio.export-formats.aiff", async () => {
	const tool = await openEditor("tone.wav");
	const audio = await exported(tool, { format: "aiff", encoding: "pcm16" });
	expect(audio.format).toBe("aiff");
	expect(audio.encoding).toBe("pcm16");
	expectSameAudio(audio, await fixtureAudio("tone.wav"));
});

test("audio.export-formats.lossy", async () => {
	const tool = await openEditor("tone.wav");
	for (const { options, decoded } of LOSSY) {
		const audio = await exported(tool, options);
		expect(audio.format).toBe(decoded);
		expectNear(lengthSeconds(audio), 1, TOLERANCE.aboutLength, `${decoded} length`);
		const frequency = zeroCrossingFrequency(audio);
		expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, `${decoded} frequency`);
		expectNear(rmsDb(audio), -9, TOLERANCE.aboutLevel, `${decoded} RMS`);
		if (decoded === "ogg-opus") expect(audio.sampleRate).toBe(48_000);
	}
});
