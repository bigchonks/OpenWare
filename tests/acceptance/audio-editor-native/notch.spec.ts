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

test("audio.notch.band", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, ["Effect", "EQ and Filters", "Notch Filter"], {
		"Frequency (Hz)": 100,
		"Q (higher value reduces width)": 1,
	});
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeLessThanOrEqual(-20);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});
