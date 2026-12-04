import { componentDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expect,
	exportAudio,
	fixtureAudio,
	importEach,
	selectAll,
	test,
} from "./support.ts";

test("audio.classic-filters.butterworth", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "Legacy", "Classic Filters"], {
		"Filter Type": "Butterworth",
		Subtype: "Lowpass",
		Order: "4",
		"Cutoff (Hz)": 1000,
	});
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(5000)).toBeLessThanOrEqual(-40);
	expect(Math.abs(change(100))).toBeLessThan(1);
});
