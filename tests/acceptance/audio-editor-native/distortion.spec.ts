import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

test("audio.distortion.hard-clip", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Distortion and Modulation", "Distortion"], {
		"Distortion type": "Hard Clipping",
		"Clipping level (dB)": -12,
		"Make-up Gain": 0,
	});
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), -12, TOLERANCE.aboutLevel, "peak (dBFS)");
	expect(longestRunAtPeak(audio)).toBeGreaterThanOrEqual(3);
});
