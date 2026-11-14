import { expect, test } from "vitest";
import { openEditor, selectedTracks, waveTrack } from "./support.ts";

test("audio.track-focus.move", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.focus", { track: 0 });
	await tool.run("focus.next");
	await tool.run("focus.next");
	await tool.run("focus.toggle");
	expect(tool.state().focus).toBe(2);
	expect(selectedTracks(tool)).toEqual([2]);
});

test("audio.track-focus.select", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.focus", { track: 0 });
	expect(selectedTracks(tool)).toEqual([]);
	await tool.run("focus.next-select");
	expect(tool.state().focus).toBe(1);
	expect(selectedTracks(tool)).toEqual([0, 1]);
});

test("audio.track-focus.mute-solo", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await tool.run("track.focus", { track: 1 });
	await tool.run("track.mute");
	await tool.run("track.solo");
	expect(waveTrack(tool, 1).mute).toBe(true);
	expect(waveTrack(tool, 1).solo).toBe(true);
});

test("audio.track-focus.gain", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.focus", { track: 0 });
	await tool.run("track.gain", { gain: -6 });
	expect(waveTrack(tool).gain, "the Gain slider reads -6.0 dB").toBe(-6);
});

test("audio.track-focus.menu", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.focus", { track: 0 });
	const items = (await tool.run("track.menu")) as string[];
	expect(items[0], "the focused first item").toBe("Rename Track");
	expect(tool.state().focus).toBe(0);
});
