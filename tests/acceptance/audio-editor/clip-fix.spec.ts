import { expect, test } from "@openware/e2e";
import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, openWith, selectAll } from "./support.ts";

test("audio.clip-fix.peaks", async ({ page }) => {
	const tool = await openWith(page, "clipped.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Noise Removal and Repair", "Clip Fix"]);
	const audio = await exportAudio(page, tool);
	expect(peakDb(audio)).toBeGreaterThanOrEqual(-9);
	expect(peakDb(audio)).toBeLessThanOrEqual(-3);
	expect(longestRunAtPeak(audio)).toBeLessThan(3);
});
