import { isSilent, lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	db,
	expectNear,
	exported,
	makeStereo,
	makeTone,
	openFiles,
	problemAfter,
	random,
	selectAll,
	spanName,
	TOLERANCE,
	trackNames,
	waveTrack,
} from "./support.ts";

test("audio.track-format.mono", async () => {
	const stereo = makeStereo(random("audio.track-format.mono"));
	const tool = await openFiles(stereo.file);
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.mix-stereo-to-mono");
	expect(waveTrack(tool).channels, "the track is mono").toBe(1);
	const audio = await exported(tool);
	expect(audio.channels, "a default export of mono tracks is mono").toHaveLength(1);
	// The mean of the tone and the silence.
	expectNear(peakDb(audio), db(stereo.amplitude / 2), TOLERANCE.level, "peak");
});

test("audio.track-format.swap", async () => {
	const stereo = makeStereo(random("audio.track-format.swap"));
	const tool = await openFiles(stereo.file);
	await tool.run("track.swap-channels", { track: 0 });
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(true);
	expectNear(peakDb(audio, "whole", 1), db(stereo.amplitude), TOLERANCE.level, "right peak");
});

test("audio.track-format.split", async () => {
	const stereo = makeStereo(random("audio.track-format.split"));
	const tool = await openFiles(stereo.file);
	await tool.run("track.split-stereo", { track: 0 });
	expect(trackNames(tool)).toEqual(["stereo", "stereo"]);
	expect(waveTrack(tool, 0).channels, "the first track is mono").toBe(1);
	expect(waveTrack(tool, 1).channels, "the second track is mono").toBe(1);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), db(stereo.amplitude), TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});

test("audio.track-format.join", async () => {
	const values = random("audio.track-format.join");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file, tone.file);
	await tool.run("track.make-stereo", { track: 0 });
	expect(tool.state().tracks).toHaveLength(1);
	expect(waveTrack(tool).channels, "the track is stereo").toBe(2);
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), db(tone.amplitude), TOLERANCE.level, "left peak");
	expectNear(peakDb(audio, "whole", 1), db(tone.amplitude), TOLERANCE.level, "right peak");

	// A stereo track below is not one to join, so nothing changes.
	const unlike = await openFiles(tone.file, makeStereo(values).file);
	await problemAfter(unlike, () => unlike.run("track.make-stereo", { track: 0 }));
	expect(trackNames(unlike)).toEqual(["tone", "stereo"]);
	expect(waveTrack(unlike).channels, "the mono track stays mono").toBe(1);
});

test("audio.track-format.rate", async () => {
	const tone = makeTone(random("audio.track-format.rate"));
	const tool = await openFiles(tone.file);
	await tool.run("track.rate", { track: 0, rate: 22050 });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, 2 * tone.seconds)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2 * tone.seconds, TOLERANCE.length, "length");
	const frequency = tone.frequency / 2;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.resample", async () => {
	const tone = makeTone(random("audio.track-format.resample"));
	const tool = await openFiles(tone.file);
	await tool.run("track.select", { track: 0 });
	await tool.run("tracks.resample", { rate: 22050 });
	expect(waveTrack(tool).rate).toBe(22050);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
});

test("audio.track-format.render", async () => {
	const tone = makeTone(random("audio.track-format.render"));
	const tool = await openFiles(tone.file, tone.file);
	await tool.run("track.gain", { track: 1, gain: -6 });
	await selectAll(tool);
	await tool.run("tracks.mix-and-render");
	expect(tool.state().tracks).toHaveLength(1);
	// The tone, and the tone 6 dB down, together.
	const peak = db(tone.amplitude * (1 + 10 ** (-6 / 20)));
	expectNear(peakDb(await exported(tool)), peak, TOLERANCE.level, "peak");
});
