import { lengthSeconds, peakDb } from "@openware/e2e/audio";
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

test("audio.legacy-dynamics.compressor", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Legacy", "Legacy Compressor"]);
	const audio = await exportAudio(app);
	expect(peakDb(audio)).toBeGreaterThanOrEqual(-0.5);
	expect(peakDb(audio)).toBeLessThanOrEqual(0);
});

test("audio.legacy-dynamics.limiter", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Legacy", "Legacy Limiter"], {
		Type: "Hard Limit",
		"Limit to (dB)": -10,
	});
	const audio = await exportAudio(app);
	expectNear(peakDb(audio), -10, TOLERANCE.aboutLevel, "peak (dBFS)");
	expect(peakDb(audio)).toBeLessThanOrEqual(-9.9);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length (s)");
});
