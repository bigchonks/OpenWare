import { expect, test } from "@openware/e2e";
import { componentDb, rmsDb } from "@openware/e2e/audio";
import { applyEffect, exportAudio, fixtureAudio, openWith, selectAll } from "./support.ts";

const HIGH_PASS: [string, ...string[]] = ["Effect", "EQ and Filters", "High-Pass Filter"];
const LOW_PASS: [string, ...string[]] = ["Effect", "EQ and Filters", "Low-Pass Filter"];

test("audio.pass-filters.high", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, HIGH_PASS, {
		"Frequency (Hz)": 1000,
		"Roll-off (dB per octave)": "12 dB",
	});
	const audio = await exportAudio(page, tool);
	const chord = await fixtureAudio("chord.wav");
	const fall = componentDb(chord, 100) - componentDb(audio, 100);
	expect(fall, "fall of the 100 Hz component").toBeGreaterThanOrEqual(30);
	const change = Math.abs(componentDb(audio, 5000) - componentDb(chord, 5000));
	expect(change, "change of the 5,000 Hz component").toBeLessThan(1);
});

test("audio.pass-filters.low", async ({ page }) => {
	const tool = await openWith(page, "chord.wav");
	await selectAll(tool);
	await applyEffect(tool, LOW_PASS, {
		"Frequency (Hz)": 1000,
		"Roll-off (dB per octave)": "12 dB",
	});
	const audio = await exportAudio(page, tool);
	const chord = await fixtureAudio("chord.wav");
	const fall = componentDb(chord, 5000) - componentDb(audio, 5000);
	expect(fall, "fall of the 5,000 Hz component").toBeGreaterThanOrEqual(20);
	const change = Math.abs(componentDb(audio, 100) - componentDb(chord, 100));
	expect(change, "change of the 100 Hz component").toBeLessThan(1);
});

test("audio.pass-filters.default", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, HIGH_PASS, { "Frequency (Hz)": 4000 });
	const fall = rmsDb(await fixtureAudio("tone.wav")) - rmsDb(await exportAudio(page, tool));
	expect(fall, "fall of the RMS").toBeGreaterThanOrEqual(18);
	expect(fall, "fall of the RMS").toBeLessThanOrEqual(25);
});
