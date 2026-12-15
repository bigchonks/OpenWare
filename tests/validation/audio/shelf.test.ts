import { expect, test } from "vitest";
import { componentChanges, makeChord, openFiles, random, selectAll } from "./support.ts";

test("audio.shelf.low", async () => {
	const chord = makeChord(random("audio.shelf.low"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.shelf-filter");
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(-5);
	expect(change(100), "100 Hz change").toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);
});

test("audio.shelf.high", async () => {
	const chord = makeChord(random("audio.shelf.high"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.shelf-filter", { filterType: "high-shelf" });
	const change = await componentChanges(tool, chord.file);
	expect(change(5000), "5,000 Hz change").toBeLessThanOrEqual(-5);
	expect(change(5000), "5,000 Hz change").toBeGreaterThanOrEqual(-7);
	expect(Math.abs(change(100)), "100 Hz change").toBeLessThan(1);
});
