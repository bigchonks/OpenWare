import { expect, test } from "vitest";
import {
	componentChanges,
	expectNear,
	makeChord,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.classic-filters.butterworth", async () => {
	const chord = makeChord(random("audio.classic-filters.butterworth"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.classic-filters", {
		filterType: "butterworth",
		subtype: "lowpass",
		order: 4,
		cutoff: 1000,
	});
	const change = await componentChanges(tool, chord.file);
	expect(change(5000), "5,000 Hz change").toBeLessThanOrEqual(-40);
	expect(Math.abs(change(100)), "100 Hz change").toBeLessThan(1);

	// At its Cutoff a Butterworth filter of any order lets half the power through: 3 dB less.
	const higher = await openFiles(chord.file);
	await selectAll(higher);
	await higher.run("effect.classic-filters", {
		filterType: "butterworth",
		subtype: "lowpass",
		order: 4,
		cutoff: 5000,
	});
	const less = await componentChanges(higher, chord.file);
	expectNear(less(5000), -3, TOLERANCE.aboutLevel, "change at the cutoff of 5,000 Hz");
	expect(Math.abs(less(100)), "100 Hz change").toBeLessThan(1);
});
