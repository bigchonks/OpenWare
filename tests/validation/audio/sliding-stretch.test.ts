import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeShortTone,
	openFiles,
	random,
	select,
	selectAll,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

test("audio.sliding-stretch.pitch", async () => {
	const tone = makeShortTone(random("audio.sliding-stretch.pitch"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.sliding-stretch", { initialPitchShift: 12, finalPitchShift: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	const octave = 2 * tone.frequency;
	expectNear(frequency, octave, octave * TOLERANCE.aboutFrequency, "middle-half frequency");
	// A short selection is slid as well as a long one.
	await select(tool, 0.3, 0.4);
	await tool.run("effect.sliding-stretch", { initialPitchShift: 12, finalPitchShift: 12 });
	const end = Math.max(0, ...waveTrack(tool).clips.map((clip) => clip.end));
	expectNear(
		end,
		lengthSeconds(audio),
		TOLERANCE.aboutLength,
		"the track's end after a short slide",
	);
});

test("audio.sliding-stretch.tempo", async () => {
	const tone = makeShortTone(random("audio.sliding-stretch.tempo"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.sliding-stretch", { finalTempoChange: 100 });
	const audio = await exported(tool);
	expect(lengthSeconds(audio), "length").toBeGreaterThanOrEqual(0.6 * tone.seconds);
	expect(lengthSeconds(audio), "length").toBeLessThanOrEqual(0.85 * tone.seconds);
	const frequency = zeroCrossingFrequency(audio, "middle half");
	const { frequency: expected } = tone;
	expectNear(frequency, expected, expected * TOLERANCE.aboutFrequency, "middle-half frequency");
});
