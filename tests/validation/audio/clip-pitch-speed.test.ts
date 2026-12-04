import { type Audio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	exported,
	openEditor,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

/** tone.wav open with its clip selected, as a double-click inside it does. */
async function toneClipSelected(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await tool.run("select.clip", { track: 0, clip: 0 });
	return tool;
}

function middleFrequency(audio: Audio): number {
	return zeroCrossingFrequency(audio, "middle half");
}

test("audio.clip-pitch-speed.pitch", async () => {
	const tool = await toneClipSelected();
	await tool.run("clip.pitch-speed", { semitones: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(middleFrequency(audio), 880, 880 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.clip-pitch-speed.speed", async () => {
	const tool = await toneClipSelected();
	await tool.run("clip.pitch-speed", { speed: 200 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.500 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.aboutFrequency, "frequency");
});

test("audio.clip-pitch-speed.keys", async () => {
	const tool = await toneClipSelected();
	for (let i = 0; i < 3; i++) await tool.run("clip.pitch-up");
	expect(waveTrack(tool).clips[0]?.pitch, "the Clip pitch button reads +3").toBe(3);
	const audio = await exported(tool);
	expectNear(middleFrequency(audio), 523, 523 * TOLERANCE.aboutFrequency, "middle-half frequency");
});

test("audio.clip-pitch-speed.render", async () => {
	const tool = await toneClipSelected();
	await tool.run("clip.pitch-speed", { semitones: 12 });
	expect(waveTrack(tool).clips[0]?.pitch).toBe(12);
	await tool.run("clip.render-pitch-speed");
	const audio = await exported(tool);
	expectNear(middleFrequency(audio), 880, 880 * TOLERANCE.frequency, "middle-half frequency");
	expect(waveTrack(tool).clips[0]?.pitch, "the Clip pitch button is gone").toBe(0);
	expect(tool.state().disabled).toContain("clip.render-pitch-speed");
});
