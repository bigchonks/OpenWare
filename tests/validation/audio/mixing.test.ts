import { isSilent, lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

test("audio.mixing.pan-left", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.pan-left");
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.mixing.gain", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.gain", { track: 0, gain: -6 });
	expect(waveTrack(tool).gain, "the Gain slider reads -6.0 dB").toBe(-6);
	expectNear(peakDb(await exported(tool)), -12.04, TOLERANCE.level, "peak");
});

test("audio.mixing.mute", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await tool.run("track.mute", { track: 1 });
	expect(waveTrack(tool, 1).mute).toBe(true);
	expectNear(peakDb(await exported(tool)), -6.02, TOLERANCE.level, "peak");
});

test("audio.mixing.solo", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.solo", { track: 2 });
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(1);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expectSameAudio(audio, await fixtureAudio("gap.wav"));
});

test("audio.mixing.all-muted", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("tracks.mute-all");
	expect(waveTrack(tool, 0).mute).toBe(true);
	expect(waveTrack(tool, 1).mute).toBe(true);
	await expect(tool.save(), "no file is saved while all audio is muted").rejects.toThrow(/muted/i);
});
