import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeTone,
	openEditor,
	openFiles,
	random,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

// The Mixer's strips run the track commands, as the track's control panel does.

test("audio.mixer.gain", async () => {
	const tone = makeTone(random("audio.mixer.gain"));
	const tool = await openFiles(tone.file);
	// Page Down on the strip's Gain slider lowers it by 6 dB.
	await tool.run("track.gain", { track: 0, gain: -6 });
	expect(waveTrack(tool).gain, "the track's Gain slider reads -6.0 dB").toBe(-6);
	expectNear(peakDb(await exported(tool)), db(tone.amplitude) - 6, TOLERANCE.level, "the peak");
});

test("audio.mixer.mute", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("track.mute", { track: 1 });
	expect(waveTrack(tool, 1).mute, "gap's Mute reads as pressed").toBe(true);
	expect(waveTrack(tool, 0).mute, "tone's Mute").toBe(false);
});
