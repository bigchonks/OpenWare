import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.change-tempo.double", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.change-tempo", { percentChange: 100 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-tempo.bpm", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.change-tempo", { beatsPerMinuteFrom: 120, beatsPerMinuteTo: 60 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});
