import { expect, test } from "@openware/e2e";
import { componentDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

test("audio.classic-filters.butterworth", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Legacy", "Classic Filters"], {
		"Filter Type": "Butterworth",
		Subtype: "Lowpass",
		Order: "4",
		"Cutoff (Hz)": 1000,
	});
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(5000)).toBeLessThanOrEqual(-40);
	expect(Math.abs(change(100))).toBeLessThan(1);
});
