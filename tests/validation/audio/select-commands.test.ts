import { expect, test } from "vitest";
import {
	detachAtSilences,
	expectSelection,
	exported,
	openEditor,
	select,
	selectAll,
	selectedTracks,
	setCursor,
} from "./support.ts";

test("audio.select-commands.all-tracks", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await select(tool, 0.2, 0.8);
	await tool.run("select.all-tracks");
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, 0.2, 0.8);
});

test("audio.select-commands.to-ends", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 1);
	await tool.run("select.cursor-to-track-end");
	expectSelection(tool, 1, 3);
	await setCursor(tool, 2);
	await tool.run("select.track-start-to-cursor");
	expectSelection(tool, 0, 2);
});

test("audio.select-commands.store", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 0.2, 0.4);
	await tool.run("select.store");
	await selectAll(tool);
	expectSelection(tool, 0, 3);
	await tool.run("select.retrieve");
	expectSelection(tool, 0.2, 0.4);
});

test("audio.select-commands.zero", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.001, 0.5);
	await tool.run("select.zero-crossings");
	const samples = (await exported(tool, { range: "selection" })).channels[0] ?? new Float32Array();
	expect(samples.length, "samples exported").toBeGreaterThan(0);
	expect(Math.abs(samples[0] ?? 1), "the first sample").toBeLessThanOrEqual(0.02);
	expect(Math.abs(samples.at(-1) ?? 1), "the last sample").toBeLessThanOrEqual(0.02);
});

test("audio.select-commands.next-clip", async () => {
	const tool = await openEditor("gap.wav");
	await detachAtSilences(tool);
	await tool.run("select.clip", { track: 0, clip: 0 });
	expectSelection(tool, 0, 0.5);
	await tool.run("select.next-clip");
	expectSelection(tool, 2.5, 3);
	await tool.run("select.previous-clip");
	expectSelection(tool, 0, 0.5);
});
