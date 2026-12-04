import { expect, test } from "@openware/e2e";
import { rmsDb } from "@openware/e2e/audio";
import { choose, exportAudio, openWith, selectAll } from "./support.ts";

test("audio.studio-fade-out.fade", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Fading", "Studio Fade Out");
	const audio = await exportAudio(page, tool);
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(20);
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN)).toBeLessThanOrEqual(0.001);
});
