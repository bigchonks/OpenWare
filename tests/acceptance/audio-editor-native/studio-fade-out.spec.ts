import { rmsDb } from "@openware/e2e/audio";
import { choose, expect, exportAudio, importEach, selectAll, test } from "./support.ts";

test("audio.studio-fade-out.fade", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await choose(app, "Effect", "Fading", "Studio Fade Out");
	const audio = await exportAudio(app);
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(20);
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN)).toBeLessThanOrEqual(0.001);
});
