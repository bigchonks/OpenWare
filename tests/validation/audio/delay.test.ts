import { lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.delay.default", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.delay");
	const audio = await exported(tool);
	const tail = { start: 2.25, end: 2.5 };
	expectNear(lengthSeconds(audio), 2.5, TOLERANCE.length, "length");
	expectNear(peakDb(audio, tail), -36, TOLERANCE.aboutLevel, "peak of 2.25 to 2.5 s");
	expectNear(zeroCrossingFrequency(audio, tail), 440, 440 * TOLERANCE.frequency, "tail frequency");
});

test("audio.delay.fixed", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.delay", { allowDurationToChange: false });
	expectNear(lengthSeconds(await exported(tool)), 1, TOLERANCE.length, "length");
});
