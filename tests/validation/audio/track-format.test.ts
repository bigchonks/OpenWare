import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	openEditor,
	selectAll,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "./support.ts";

test("audio.track-format.mono", async () => {
	const tool = await openEditor("stereo.wav");
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.mix-stereo-to-mono");
	expect(waveTrack(tool).channels, "the track is mono").toBe(1);
	const audio = await exported(tool);
	expect(audio.channels, "a default export of mono tracks is mono").toHaveLength(1);
	expectNear(peakDb(audio), -12.04, TOLERANCE.level, "peak");
});

test("audio.track-format.swap", async () => {
	const tool = await openEditor("stereo.wav");
	await tool.run("track.swap-channels", { track: 0 });
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(true);
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.split", async () => {
	const tool = await openEditor("stereo.wav");
	await tool.run("track.split-stereo", { track: 0 });
	expect(trackNames(tool)).toEqual(["stereo", "stereo"]);
	expect(waveTrack(tool, 0).channels, "the first track is mono").toBe(1);
	expect(waveTrack(tool, 1).channels, "the second track is mono").toBe(1);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.track-format.join", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await tool.run("track.make-stereo", { track: 0 });
	expect(tool.state().tracks).toHaveLength(1);
	expect(waveTrack(tool).channels, "the track is stereo").toBe(2);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -6.02, TOLERANCE.level, "left peak");
	expectNear(peakDb(audio, "whole", 1), -6.02, TOLERANCE.level, "right peak");
});

test("audio.track-format.rate", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.rate", { track: 0, rate: 22050 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 2.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.resample", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.resample", { rate: 22050 });
	expect(waveTrack(tool).rate).toBe(22050);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.render", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await tool.run("track.gain", { track: 1, gain: -6 });
	await selectAll(tool);
	await tool.run("tracks.mix-and-render");
	expect(tool.state().tracks).toHaveLength(1);
	expectNear(peakDb(await exported(tool)), -2.5, TOLERANCE.level, "peak");
});
