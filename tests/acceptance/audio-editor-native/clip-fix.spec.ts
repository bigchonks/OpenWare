import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import { applyEffect, expect, exportAudio, importEach, selectAll, test } from "./support.ts";

test("audio.clip-fix.peaks", async ({ app }) => {
	await importEach(app, "clipped.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Noise Removal and Repair", "Clip Fix"]);
	const audio = await exportAudio(app);
	expect(peakDb(audio)).toBeGreaterThanOrEqual(-9);
	expect(peakDb(audio)).toBeLessThanOrEqual(-3);
	expect(longestRunAtPeak(audio)).toBeLessThan(3);
});
