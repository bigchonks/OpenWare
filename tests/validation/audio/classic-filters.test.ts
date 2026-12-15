import { expect, test } from "vitest";
import { componentChanges, makeChord, openFiles, random, selectAll } from "./support.ts";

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
});
