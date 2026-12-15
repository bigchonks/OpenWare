import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	effectSettings,
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

test("audio.change-pitch.octave", async () => {
	const tone = makeShortTone(random("audio.change-pitch.octave"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.change-pitch", { semitones: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	const octave = 2 * tone.frequency;
	expectNear(frequency, octave, octave * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-pitch.detect", async () => {
	const values = random("audio.change-pitch.detect");
	// A note from F#4 to C5, in tune to the nearest hertz.
	const semitones = values.int(-3, 3);
	const tone = makeShortTone(values, { frequency: Math.round(440 * 2 ** (semitones / 12)) });
	const to = Math.round(tone.frequency * values.float(1.2, 1.6));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	const opened = await effectSettings(tool, "effect.change-pitch");
	expect(opened.pitchFrom, "Pitch from on opening").toBe(NOTE_NAMES[(9 + semitones + 12) % 12]);
	const found = Number(opened.frequencyFrom);
	const from = tone.frequency;
	expectNear(found, from, from * TOLERANCE.aboutFrequency, "Frequency (Hz) from on opening");
	await tool.run("effect.change-pitch", { frequencyTo: to });
	const frequency = zeroCrossingFrequency(await exported(tool), "middle half");
	expectNear(frequency, to, to * TOLERANCE.frequency, "middle-half frequency");
});
