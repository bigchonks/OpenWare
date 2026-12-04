import { componentDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { exported, fixtureAudio, openEditor, selectAll } from "./support.ts";

test("audio.pass-filters.high", async () => {
	const tool = await openEditor("chord.wav");
	await selectAll(tool);
	await tool.run("effect.high-pass", { frequency: 1000, rollOff: 12 });
	const audio = await exported(tool);
	const chord = await fixtureAudio("chord.wav");
	const fall = componentDb(chord, 100) - componentDb(audio, 100);
	expect(fall, "fall of the 100 Hz component").toBeGreaterThanOrEqual(30);
	const change = Math.abs(componentDb(audio, 5000) - componentDb(chord, 5000));
	expect(change, "change of the 5,000 Hz component").toBeLessThan(1);
});

test("audio.pass-filters.low", async () => {
	const tool = await openEditor("chord.wav");
	await selectAll(tool);
	await tool.run("effect.low-pass", { frequency: 1000, rollOff: 12 });
	const audio = await exported(tool);
	const chord = await fixtureAudio("chord.wav");
	const fall = componentDb(chord, 5000) - componentDb(audio, 5000);
	expect(fall, "fall of the 5,000 Hz component").toBeGreaterThanOrEqual(20);
	const change = Math.abs(componentDb(audio, 100) - componentDb(chord, 100));
	expect(change, "change of the 100 Hz component").toBeLessThan(1);
});

test("audio.pass-filters.default", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.high-pass", { frequency: 4000 });
	const fall = rmsDb(await fixtureAudio("tone.wav")) - rmsDb(await exported(tool));
	expect(fall, "fall of the RMS").toBeGreaterThanOrEqual(18);
	expect(fall, "fall of the RMS").toBeLessThanOrEqual(25);
});
