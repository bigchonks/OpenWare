import { expect, test } from "@openware/e2e";
import { bandDb, peakDb, rmsDb } from "@openware/e2e/audio";
import { expectNear, exportAudio, generate, openWith, selectAll, TOLERANCE } from "./support.ts";

/** Half the width of the equal-width spectrum regions compared around 100 Hz and 5,000 Hz. */
const REGION_HALF_WIDTH = 50;

test("audio.noise.white", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await generate(tool, "Noise", { "Noise type": "White", "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(page, tool);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-6.1);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-6);
	expectNear(rmsDb(audio), -10.8, TOLERANCE.aboutLevel, "RMS");
});

test("audio.noise.pink", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await generate(tool, "Noise", { "Noise type": "Pink" });
	const audio = await exportAudio(page, tool);
	const region = (centre: number) =>
		bandDb(audio, centre - REGION_HALF_WIDTH, centre + REGION_HALF_WIDTH);
	expect(region(100) - region(5000), "100 Hz region above 5,000 Hz region").toBeGreaterThanOrEqual(
		10,
	);
});
