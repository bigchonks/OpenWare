import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const COMPRESSOR: [string, ...string[]] = ["Effect", "Volume and Compression", "Compressor"];

test("audio.compressor.ratio", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, COMPRESSOR, { "Threshold (dB)": -20, Ratio: 4 });
	const audio = await exportAudio(page, tool);
	const lastHalf = rmsDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expect(lastHalf, "RMS of the last half second").toBeGreaterThanOrEqual(-20);
	expect(lastHalf, "RMS of the last half second").toBeLessThanOrEqual(-15);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-6);
});

test("audio.compressor.make-up", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, COMPRESSOR, { "Threshold (dB)": 0, "Make-up gain (dB)": 6 });
	expectNear(peakDb(await exportAudio(page, tool)), 0, TOLERANCE.aboutLevel, "peak");
});
