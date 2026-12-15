import {
	clippedSamples,
	decodeAudio,
	isSilent,
	lengthSeconds,
	peakDb,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeGap,
	makeStereo,
	makeTone,
	openFiles,
	random,
	select,
	TOLERANCE,
} from "./support.ts";

test("audio.export.tone", async () => {
	const tone = makeTone(random("audio.export.tone"));
	const tool = await openFiles(tone.file);
	const file = await tool.save();
	expect(file.name).toBe("tone.wav");
	const audio = await decodeAudio(file.bytes);
	expect(audio.format).toBe("wav");
	expect(audio.channels).toHaveLength(1);
	expect(audio.encoding).toBe("pcm16");
	expect(audio.sampleRate).toBe(44100);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), db(tone.amplitude), TOLERANCE.level, "peak");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
});

test("audio.export.mix", async () => {
	const values = random("audio.export.mix");
	// Loud enough that the two copies together clip.
	const tone = makeTone(values, { amplitude: values.int(520, 600) / 1000 });
	const tool = await openFiles(tone.file, tone.file);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(1);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBeGreaterThan(0);
});

test("audio.export.stereo", async () => {
	const stereo = makeStereo(random("audio.export.stereo"));
	const tool = await openFiles(stereo.file);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), db(stereo.amplitude), TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.export.selection", async () => {
	const gap = makeGap(random("audio.export.selection"));
	const tool = await openFiles(gap.file);
	await select(tool, gap.resumes, gap.seconds);
	const audio = await exported(tool, { range: "selection" });
	expectNear(lengthSeconds(audio), gap.seconds - gap.resumes, TOLERANCE.length, "length");
	const { frequency } = gap;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), db(gap.amplitude), TOLERANCE.level, "peak");
});

test("audio.export.format", async () => {
	const tone = makeTone(random("audio.export.format"));
	const tool = await openFiles(tone.file);
	const audio = await exported(tool, { encoding: "pcm24", rate: 22050 });
	expect(audio.format).toBe("wav");
	expect(audio.encoding).toBe("pcm24");
	expect(audio.sampleRate).toBe(22050);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), db(tone.amplitude), TOLERANCE.level, "peak");
});
