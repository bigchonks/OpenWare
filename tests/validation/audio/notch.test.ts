import { expect, test } from "vitest";
import { componentChanges, makeChord, openFiles, random, selectAll } from "./support.ts";

test("audio.notch.band", async () => {
	const chord = makeChord(random("audio.notch.band"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.notch-filter", { frequency: 100, q: 1 });
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-20);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);
});
