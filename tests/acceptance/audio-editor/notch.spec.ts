import { expect, test } from "@openware/e2e";
import { componentDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

test("audio.notch.band", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "EQ and Filters", "Notch Filter"], {
		"Frequency (Hz)": 100,
		"Q (higher value reduces width)": 1,
	});
	const audio = await exportAudio(page, tool);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-20);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});
