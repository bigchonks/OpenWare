import { rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.noise-gate.gate", async ({ app }) => {
	await importEach(app, "noisy.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Noise Removal and Repair", "Noise Gate"], {
		"Gate threshold (dB)": -30,
	});
	const audio = await exportAudio(app);
	const original = await fixtureAudio("noisy.wav");
	const quiet = { start: 0, end: 0.4 };
	const tone = { start: 0.7, end: 1.3 };
	expect(rmsDb(audio, quiet) - rmsDb(original, quiet)).toBeLessThanOrEqual(-20);
	expect(Math.abs(rmsDb(audio, tone) - rmsDb(original, tone))).toBeLessThan(1);
});
