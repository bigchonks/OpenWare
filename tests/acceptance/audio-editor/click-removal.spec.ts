import { expect, test } from "@suite/e2e";
import { peakDb, rmsDb } from "@suite/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll } from "./support.ts";

test("audio.click-removal.clicks", async ({ page }) => {
	const tool = await openWith(page, "clicks.wav");
	await selectAll(tool);
	await applyEffect(tool, ["Effect", "Noise Removal and Repair", "Click Removal"]);
	const audio = await exportAudio(page, tool);
	expect(peakDb(audio)).toBeLessThan(-5.5);
	expectNear(rmsDb(audio), -9.03, 0.5, "RMS (dBFS)");
});
