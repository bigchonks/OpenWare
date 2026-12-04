import { test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const CHANGE_TEMPO: [string, ...string[]] = ["Effect", "Pitch and Tempo", "Change Tempo"];

test("audio.change-tempo.double", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, CHANGE_TEMPO, { "Percent Change": 100 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.5, 0.5 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});

test("audio.change-tempo.bpm", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, CHANGE_TEMPO, {
		"Beats per minute from": 120,
		"Beats per minute to": 60,
	});
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "middle-half frequency");
});
