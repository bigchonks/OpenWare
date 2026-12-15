import { expect, test } from "vitest";
import {
	componentChanges,
	effectSettings,
	makeChord,
	openFiles,
	random,
	selectAll,
} from "./support.ts";

test("audio.filter-curve.preset", async () => {
	const chord = makeChord(random("audio.filter-curve.preset"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	const telephone = await effectSettings(tool, "effect.filter-curve", { preset: "Telephone" });
	await tool.run("effect.filter-curve", telephone);
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-10);
	expect(change(5000), "5,000 Hz change").toBeLessThanOrEqual(-10);
	// A silent export falls without end at every frequency.
	const sounding = Number.isFinite(change(100)) && Number.isFinite(change(5000));
	expect(sounding, "the filtered audio still sounds").toBe(true);
});

test("audio.filter-curve.point", async () => {
	const chord = makeChord(random("audio.filter-curve.point"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	// A click at 1,000 Hz adds a point at 0 dB, and dragging the curve at 100 Hz adds one at -20 dB.
	const points = [
		{ frequency: 100, gain: -20 },
		{ frequency: 1000, gain: 0 },
	];
	await tool.run("effect.filter-curve", { points });
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-10);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(2);
});
