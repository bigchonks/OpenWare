import {
	clippedSamples,
	decodeAudio,
	isSilent,
	lengthSeconds,
	peakDb,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, select, TOLERANCE } from "./support.ts";

test("audio.export.tone", async () => {
	const tool = await openEditor("tone.wav");
	const file = await tool.save();
	expect(file.name).toBe("tone.wav");
	const audio = await decodeAudio(file.bytes);
	expect(audio.format).toBe("wav");
	expect(audio.channels).toHaveLength(1);
	expect(audio.encoding).toBe("pcm16");
	expect(audio.sampleRate).toBe(44100);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.export.mix", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(1);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "peak");
	expect(clippedSamples(audio), "clipped samples").toBeGreaterThan(0);
});

test("audio.export.stereo", async () => {
	const tool = await openEditor("stereo.wav");
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.export.selection", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 2.5, 3);
	const audio = await exported(tool, { range: "selection" });
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.export.format", async () => {
	const tool = await openEditor("tone.wav");
	const audio = await exported(tool, { encoding: "pcm24", rate: 22050 });
	expect(audio.format).toBe("wav");
	expect(audio.encoding).toBe("pcm24");
	expect(audio.sampleRate).toBe(22050);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});
