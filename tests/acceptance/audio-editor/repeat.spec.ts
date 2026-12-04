import { test } from "@openware/e2e";
import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	expectSpans,
	exportAudio,
	openWith,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.repeat.twice", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Special", "Repeat"], { "Number of repeats to add": 2 });
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	await expectSpans(tool, "tone", ["tone, 0.000 to 3.000 s"]);
});
