import { type Audio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	spanName,
	TOLERANCE,
	type Tone,
	waveTrack,
} from "./support.ts";

/** A tone drawn for `id` open with its clip selected, as a double-click inside it does. */
async function toneClipSelected(id: string): Promise<{ tool: Editor; tone: Tone }> {
	const tone = makeShortTone(random(id));
	const tool = await openFiles(tone.file);
	await tool.run("select.clip", { track: 0, clip: 0 });
	return { tool, tone };
}

function middleFrequency(audio: Audio): number {
	return zeroCrossingFrequency(audio, "middle half");
}

test("audio.clip-pitch-speed.pitch", async () => {
	const { tool, tone } = await toneClipSelected("audio.clip-pitch-speed.pitch");
	await tool.run("clip.pitch-speed", { semitones: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const octave = 2 * tone.frequency;
	expectNear(middleFrequency(audio), octave, octave * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.clip-pitch-speed.speed", async () => {
	const { tool, tone } = await toneClipSelected("audio.clip-pitch-speed.speed");
	await tool.run("clip.pitch-speed", { speed: 200 });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds / 2)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds / 2, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(
		zeroCrossingFrequency(audio),
		frequency,
		frequency * TOLERANCE.aboutFrequency,
		"frequency",
	);
});

test("audio.clip-pitch-speed.keys", async () => {
	const { tool, tone } = await toneClipSelected("audio.clip-pitch-speed.keys");
	for (let i = 0; i < 3; i++) await tool.run("clip.pitch-up");
	expect(waveTrack(tool).clips[0]?.pitch, "the Clip pitch button reads +3").toBe(3);
	const audio = await exported(tool);
	const raised = tone.frequency * 2 ** (3 / 12);
	expectNear(
		middleFrequency(audio),
		raised,
		raised * TOLERANCE.aboutFrequency,
		"middle-half frequency",
	);
});

test("audio.clip-pitch-speed.render", async () => {
	const { tool, tone } = await toneClipSelected("audio.clip-pitch-speed.render");
	await tool.run("clip.pitch-speed", { semitones: 12 });
	expect(waveTrack(tool).clips[0]?.pitch).toBe(12);
	await tool.run("clip.render-pitch-speed");
	const audio = await exported(tool);
	const octave = 2 * tone.frequency;
	expectNear(middleFrequency(audio), octave, octave * TOLERANCE.frequency, "middle-half frequency");
	expect(waveTrack(tool).clips[0]?.pitch, "the Clip pitch button is gone").toBe(0);
	expect(tool.state().disabled).toContain("clip.render-pitch-speed");
});
