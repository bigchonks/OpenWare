import { test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const CHANGE_SPEED: [string, ...string[]] = ["Effect", "Pitch and Tempo", "Change Speed and Pitch"];

test("audio.change-speed.double", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, CHANGE_SPEED, { "Speed Multiplier": 2 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.5, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 880, 880 * TOLERANCE.frequency, "frequency");
});

test("audio.change-speed.vinyl", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, CHANGE_SPEED, {
		"Standard Vinyl rpm from": "33 1/3",
		"Standard Vinyl rpm to": "45",
	});
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 0.741, 0.741 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio);
	expectNear(frequency, 594, 594 * TOLERANCE.aboutFrequency, "frequency");
});
