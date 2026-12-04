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

const BASS_AND_TREBLE: [string, ...string[]] = ["Effect", "EQ and Filters", "Bass and Treble"];

test("audio.bass-treble.bass", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, BASS_AND_TREBLE, { "Bass (dB)": 6 });
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(100)).toBeGreaterThanOrEqual(4.5);
	expect(change(100)).toBeLessThanOrEqual(6.5);
	expect(Math.abs(change(5000))).toBeLessThan(1);
});

test("audio.bass-treble.treble", async ({ app }) => {
	await importEach(app, "chord.wav");
	await selectAll(app);
	await applyEffect(app, BASS_AND_TREBLE, { "Treble (dB)": 6 });
	const audio = await exportAudio(app);
	const original = await fixtureAudio("chord.wav");
	const change = (hz: number) => componentDb(audio, hz) - componentDb(original, hz);
	expect(change(5000)).toBeGreaterThanOrEqual(4);
	expect(change(5000)).toBeLessThanOrEqual(6.5);
	expect(Math.abs(change(100))).toBeLessThan(1);
});
