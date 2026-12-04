import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

test("audio.legacy-dynamics.compressor", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Legacy", "Legacy Compressor"]);
	const audio = await exportAudio(page, tool);
	expect(peakDb(audio)).toBeGreaterThanOrEqual(-0.5);
	expect(peakDb(audio)).toBeLessThanOrEqual(0);
});

test("audio.legacy-dynamics.limiter", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Legacy", "Legacy Limiter"], {
		Type: "Hard Limit",
		"Limit to (dB)": -10,
	});
	const audio = await exportAudio(page, tool);
	expectNear(peakDb(audio), -10, TOLERANCE.aboutLevel, "peak (dBFS)");
	expect(peakDb(audio)).toBeLessThanOrEqual(-9.9);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
});
