import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	effectSettings,
	expectNear,
	exported,
	openEditor,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.change-pitch.octave", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.change-pitch", { semitones: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 880, 880 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-pitch.detect", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	const opened = await effectSettings(tool, "effect.change-pitch");
	expect(opened.pitchFrom, "Pitch from on opening").toBe("A");
	const found = Number(opened.frequencyFrom);
	expectNear(found, 440, 440 * TOLERANCE.aboutFrequency, "Frequency (Hz) from on opening");
	await tool.run("effect.change-pitch", { frequencyTo: 660 });
	const frequency = zeroCrossingFrequency(await exported(tool), "middle half");
	expectNear(frequency, 660, 660 * TOLERANCE.frequency, "middle-half frequency");
});
