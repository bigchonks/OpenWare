import { expect, test } from "vitest";
import {
	componentChanges,
	effectSettings,
	makeChord,
	openFiles,
	random,
	selectAll,
} from "./support.ts";

test("audio.bass-treble.bass", async () => {
	const chord = makeChord(random("audio.bass-treble.bass"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	// While linked, Volume follows the tone controls to keep the level: more bass, less volume.
	const linked = await effectSettings(tool, "effect.bass-treble", {
		settings: { linkVolumeControlToToneControls: true, bass: 12 },
	});
	expect(linked.volume, "linked Volume").toBeLessThan(0);
	await tool.run("effect.bass-treble", { bass: 6 });
	const change = await componentChanges(tool, chord.file);
	expect(change(100), "100 Hz change").toBeGreaterThanOrEqual(4.5);
	expect(change(100), "100 Hz change").toBeLessThanOrEqual(6.5);
	expect(Math.abs(change(5000)), "5,000 Hz change").toBeLessThan(1);
});

test("audio.bass-treble.treble", async () => {
	const chord = makeChord(random("audio.bass-treble.treble"));
	const tool = await openFiles(chord.file);
	await selectAll(tool);
	await tool.run("effect.bass-treble", { treble: 6 });
	const change = await componentChanges(tool, chord.file);
	expect(change(5000), "5,000 Hz change").toBeGreaterThanOrEqual(4);
	expect(change(5000), "5,000 Hz change").toBeLessThanOrEqual(6.5);
	expect(Math.abs(change(100)), "100 Hz change").toBeLessThan(1);
});
