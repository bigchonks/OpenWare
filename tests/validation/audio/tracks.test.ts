import { expect, test } from "vitest";
import { emptyEditor, openEditor, selectedTracks, trackNames, waveTrack } from "./support.ts";

test("audio.tracks.add", async () => {
	const tool = await emptyEditor();
	await tool.run("tracks.add-mono");
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual(["Audio 1", "Audio 2"]);
	expect(selectedTracks(tool)).toEqual([1]);
});

test("audio.tracks.rename", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("track.rename", { track: 0, name: "Lead" });
	expect(trackNames(tool)).toEqual(["Lead"]);
});

test("audio.tracks.move", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.move-top", { track: 2 });
	expect(trackNames(tool)).toEqual(["gap", "tone", "stereo"]);
	await tool.run("track.move-down", { track: 0 });
	expect(trackNames(tool)).toEqual(["tone", "gap", "stereo"]);
});

test("audio.tracks.drag", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.move", { track: 2, to: 0 });
	expect(trackNames(tool)).toEqual(["gap", "tone", "stereo"]);
});

test("audio.tracks.remove", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("track.select", { track: 0 });
	await tool.run("track.select", { track: 2, mode: "toggle" });
	expect(selectedTracks(tool)).toEqual([0, 2]);
	await tool.run("tracks.remove");
	expect(trackNames(tool)).toEqual(["stereo"]);
	await tool.run("track.delete", { track: 0 });
	expect(trackNames(tool)).toEqual([]);
});

test("audio.tracks.empty-area", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tracks.add-stereo");
	expect(trackNames(tool)).toEqual(["tone", "Audio 1"]);
	expect(waveTrack(tool, 1).channels).toBe(2);
});
