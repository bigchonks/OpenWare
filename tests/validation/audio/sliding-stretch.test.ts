import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.sliding-stretch.pitch", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.sliding-stretch", { initialPitchShift: 12, finalPitchShift: 12 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 880, 880 * TOLERANCE.aboutFrequency, "middle-half frequency");
});

test("audio.sliding-stretch.tempo", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.sliding-stretch", { finalTempoChange: 100 });
	const audio = await exported(tool);
	expect(lengthSeconds(audio), "length").toBeGreaterThanOrEqual(0.6);
	expect(lengthSeconds(audio), "length").toBeLessThanOrEqual(0.85);
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, "middle-half frequency");
});
