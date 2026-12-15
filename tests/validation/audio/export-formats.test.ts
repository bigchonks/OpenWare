import { lengthSeconds, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { AudioSaveOptions } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	db,
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
} from "./support.ts";

const LOSSY: { options: AudioSaveOptions; decoded: string }[] = [
	{ options: { format: "mp3", bitrateMode: "constant", bitrate: 128 }, decoded: "mp3" },
	{ options: { format: "ogg" }, decoded: "ogg-vorbis" },
	{ options: { format: "opus" }, decoded: "ogg-opus" },
];

test("audio.export-formats.flac", async () => {
	const tone = makeTone(random("audio.export-formats.flac"));
	const tool = await openFiles(tone.file);
	const audio = await exported(tool, { format: "flac" });
	expect(audio.format).toBe("flac");
	expectSameAudio(audio, await decoded(tone.file));
});

test("audio.export-formats.aiff", async () => {
	const tone = makeTone(random("audio.export-formats.aiff"));
	const tool = await openFiles(tone.file);
	const audio = await exported(tool, { format: "aiff", encoding: "pcm16" });
	expect(audio.format).toBe("aiff");
	expect(audio.encoding).toBe("pcm16");
	expectSameAudio(audio, await decoded(tone.file));
});

test("audio.export-formats.lossy", async () => {
	const tone = makeTone(random("audio.export-formats.lossy"));
	const tool = await openFiles(tone.file);
	for (const { options, decoded: format } of LOSSY) {
		const audio = await exported(tool, options);
		expect(audio.format).toBe(format);
		expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.aboutLength, `${format} length`);
		const { frequency } = tone;
		const found = zeroCrossingFrequency(audio);
		expectNear(found, frequency, frequency * TOLERANCE.aboutFrequency, `${format} frequency`);
		const rms = db(tone.amplitude / Math.SQRT2);
		expectNear(rmsDb(audio), rms, TOLERANCE.aboutLevel, `${format} RMS`);
		if (format === "ogg-opus") expect(audio.sampleRate).toBe(48_000);
	}
});
