import { expect, test } from "vitest";
import {
	expectSelection,
	openEditor,
	select,
	selectAll,
	selectedTracks,
	setCursor,
} from "./support.ts";

test("audio.selection.drag", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	expect(selectedTracks(tool)).toEqual([0]);
	expectSelection(tool, 0.25, 0.75);
});

test("audio.selection.shift-click", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.25);
	await tool.run("select.extend", { to: 0.75 });
	expectSelection(tool, 0.25, 0.75);
});

test("audio.selection.typed", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.1);
	await tool.run("select.time", { start: 0.2 });
	await tool.run("select.time", { end: 0.6 });
	expectSelection(tool, 0.2, 0.6);
	expect(selectedTracks(tool)).toEqual([0]);
});

test("audio.selection.tracks", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await select(tool, 0.2, 0.8, [0, 1]);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, 0.2, 0.8);
	await tool.run("track.select", { track: 1, mode: "toggle" });
	expect(selectedTracks(tool)).toEqual([0]);
	expectSelection(tool, 0.2, 0.8);
});

test("audio.selection.all", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await selectAll(tool);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, 0, 3);
});

test("audio.selection.mode", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("view.selection-mode", { mode: "start-length" });
	expect(tool.state().view.selectionMode).toBe("start-length");
	expectSelection(tool, 0.25, 0.75);
});
