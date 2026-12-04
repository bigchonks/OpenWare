import { expect, test } from "@openware/e2e";
import { rmsDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

test("audio.noise-gate.gate", async ({ page }) => {
	const tool = await openWith(page, "noisy.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Noise Removal and Repair", "Noise Gate"], {
		"Gate threshold (dB)": -30,
	});
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("noisy.wav");
	const quiet = { start: 0, end: 0.4 };
	const tone = { start: 0.7, end: 1.3 };
	expect(rmsDb(audio, quiet) - rmsDb(original, quiet)).toBeLessThanOrEqual(-20);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(original, tone))).toBeLessThan(1);
});
