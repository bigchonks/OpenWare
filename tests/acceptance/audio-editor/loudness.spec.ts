import { test } from "@openware/e2e";
import { integratedLoudness, rmsDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const LOUDNESS_NORMALIZATION: [string, ...string[]] = [
	"Effect",
	"Volume and Compression",
	"Loudness Normalization",
];

test("audio.loudness.lufs", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, LOUDNESS_NORMALIZATION);
	const audio = await exportAudio(page, tool);
	expectNear(integratedLoudness(audio, true), -23, 0.5, "integrated loudness (LUFS)");
});

test("audio.loudness.rms", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, LOUDNESS_NORMALIZATION, { Normalize: "RMS", Target: -20 });
	const audio = await exportAudio(page, tool);
	expectNear(rmsDb(audio), -20, TOLERANCE.level, "RMS (dBFS)");
});
