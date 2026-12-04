import { bandDb, peakDb, rmsDb } from "@openware/e2e/audio";
import {
	expect,
	expectNear,
	exportAudio,
	generate,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

/** Half the width of the equal-width spectrum regions compared around 100 Hz and 5,000 Hz. */
const REGION_HALF_WIDTH = 50;

test("audio.noise.white", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await generate(app, "Noise", { "Noise type": "White", "Amplitude (0-1)": 0.5 });
	const audio = await exportAudio(app);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-6.1);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-6);
	expectNear(rmsDb(audio), -10.8, TOLERANCE.aboutLevel, "RMS");
});

test("audio.noise.pink", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await generate(app, "Noise", { "Noise type": "Pink" });
	const audio = await exportAudio(app);
	const region = (centre: number) =>
		bandDb(audio, centre - REGION_HALF_WIDTH, centre + REGION_HALF_WIDTH);
	expect(region(100) - region(5000), "100 Hz region above 5,000 Hz region").toBeGreaterThanOrEqual(
		10,
	);
});
