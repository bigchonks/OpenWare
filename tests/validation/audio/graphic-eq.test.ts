import { expect, test } from "vitest";
import {
	componentChanges,
	effectSettings,
	makeChord,
	openFiles,
	random,
	selectAll,
} from "./support.ts";

test("audio.graphic-eq.band", async () => {
	const chord = makeChord(random("audio.graphic-eq.band"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.graphic-eq", { bands: { 100: -12 } });
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-9);
	expect(change(100), "100 Hz change").toBeGreaterThanOrEqual(-13);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);
});

test("audio.graphic-eq.flatten", async () => {
	const chord = makeChord(random("audio.graphic-eq.flatten"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	const typed = await effectSettings(tool, "effect.graphic-eq", {
		settings: { bands: { 100: -12 } },
	});
	const bands = typed.bands as Readonly<Record<string, number>>;
	expect(Object.keys(bands), "the bands").toHaveLength(31);
	expect(bands["100"], "the 100 Hz band").toBe(-12);
	// Flatten sets every band to 0 dB, which the dialog then applies.
	const flat = Object.fromEntries(Object.keys(bands).map((frequency) => [frequency, 0]));
	await tool.run("effect.graphic-eq", { bands: flat });
	const change = await componentChanges(tool, chord.file);
	expect(Math.abs(change(100)), "100 Hz change").toBeLessThan(0.5);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(0.5);
});
