import { expect, test } from "@openware/e2e";
import { rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expectNear, exportAudio, generate, openWith, selectAll } from "./support.ts";

test("audio.chirp.default", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await generate(tool, "Chirp");
	const audio = await exportAudio(page, tool);
	const start = zeroCrossingFrequency(audio, "first 10 %");
	const end = zeroCrossingFrequency(audio, "last 10 %");
	expectNear(start, 480, 480 * 0.03, "first 10 % frequency");
	expectNear(end, 1275, 1275 * 0.03, "last 10 % frequency");
	expect(rmsDb(audio, "first 10 %") - rmsDb(audio, "last 10 %")).toBeGreaterThanOrEqual(10);
});
