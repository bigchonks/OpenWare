import { test } from "@openware/e2e";
import { lengthSeconds, peakDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const DELAY: [string, ...string[]] = ["Effect", "Delay and Reverb", "Delay"];

test("audio.delay.default", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, DELAY);
	const audio = await exportAudio(page, tool);
	const tail = { start: 2.25, end: 2.5 };
	expectNear(lengthSeconds(audio), 2.5, TOLERANCE.length, "length (s)");
	expectNear(peakDb(audio, tail), -36, TOLERANCE.aboutLevel, "peak of 2.25 to 2.5 s");
	expectNear(
		zeroCrossingFrequency(audio, tail),
		440,
		440 * TOLERANCE.frequency,
		"frequency of 2.25 to 2.5 s",
	);
});

test("audio.delay.fixed", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, DELAY, { "Allow duration to change": "No" });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
});
