import { isSilent, lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	makeGap,
	makeStereo,
	makeTone,
	openEditor,
	openFiles,
	problemAfter,
	random,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

test("audio.mixing.pan-left", async () => {
	const tone = makeTone(random("audio.mixing.pan-left"));
	const tool = await openFiles(tone.file);
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.pan-left");
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), db(tone.amplitude), TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.mixing.gain", async () => {
	const tone = makeTone(random("audio.mixing.gain"));
	const tool = await openFiles(tone.file);
	await tool.run("track.gain", { track: 0, gain: -6 });
	expect(waveTrack(tool).gain, "the Gain slider reads -6.0 dB").toBe(-6);
	expectNear(peakDb(await exported(tool)), db(tone.amplitude) - 6, TOLERANCE.level, "peak");
	// The gain is from -36 to 36 dB, whether a value beyond is refused or brought back into range.
	await problemAfter(tool, () => tool.run("track.gain", { track: 0, gain: 50 }));
	expect(waveTrack(tool).gain, "the gain after 50 dB").toBeLessThanOrEqual(36);
	await problemAfter(tool, () => tool.run("track.gain", { track: 0, gain: -50 }));
	expect(waveTrack(tool).gain, "the gain after -50 dB").toBeGreaterThanOrEqual(-36);
});

test("audio.mixing.mute", async () => {
	const tone = makeTone(random("audio.mixing.mute"));
	const tool = await openFiles(tone.file, tone.file);
	await tool.run("track.mute", { track: 1 });
	expect(waveTrack(tool, 1).mute).toBe(true);
	expectNear(peakDb(await exported(tool)), db(tone.amplitude), TOLERANCE.level, "peak");
});

test("audio.mixing.solo", async () => {
	const values = random("audio.mixing.solo");
	const [tone, stereo, gap] = [makeTone(values), makeStereo(values), makeGap(values)];
	const tool = await openFiles(tone.file, stereo.file, gap.file);
	await tool.run("track.solo", { track: 2 });
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(1);
	expectNear(lengthSeconds(audio), gap.seconds, TOLERANCE.length, "length");
	expectSameAudio(audio, await decoded(gap.file));
});

test("audio.mixing.all-muted", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("tracks.mute-all");
	expect(waveTrack(tool, 0).mute).toBe(true);
	expect(waveTrack(tool, 1).mute).toBe(true);
	await expect(tool.save(), "no file is saved while all audio is muted").rejects.toThrow(/muted/i);
});
