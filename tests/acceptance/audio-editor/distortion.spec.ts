import { expect, test } from "@openware/e2e";
import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

test("audio.distortion.hard-clip", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Distortion and Modulation", "Distortion"], {
		"Distortion type": "Hard Clipping",
		"Clipping level (dB)": -12,
		"Make-up Gain": 0,
	});
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), -12, TOLERANCE.aboutLevel, "peak (dBFS)");
	expect(longestRunAtPeak(audio)).toBeGreaterThanOrEqual(3);
});
