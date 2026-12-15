import { expect, test } from "vitest";
import type { HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	emptyEditor,
	makeTone,
	openEditor,
	openFiles,
	random,
	selectedTracks,
	trackNames,
	waveTrack,
	word,
} from "./support.ts";

/** Three short tones drawn for `id`, each named with a word of its own, and the names. */
function namedTones(id: string): { files: HeadlessFile[]; names: string[] } {
	const values = random(id);
	const names: string[] = [];
	while (names.length < 3) names.push(word(values, names));
	const files = names.map((name) => makeTone(values, { seconds: 0.5 }, `${name}.wav`).file);
	return { files, names };
}

test("audio.tracks.add", async () => {
	const tool = await emptyEditor();
	await tool.run("tracks.add-mono");
	await tool.run("tracks.add-mono");
	expect(trackNames(tool)).toEqual(["Audio 1", "Audio 2"]);
	expect(selectedTracks(tool)).toEqual([1]);
});

test("audio.tracks.rename", async () => {
	const values = random("audio.tracks.rename");
	const tone = makeTone(values);
	const name = word(values);
	const tool = await openFiles(tone.file);
	await tool.run("track.rename", { track: 0, name });
	expect(trackNames(tool)).toEqual([name]);
});

test("audio.tracks.move", async () => {
	const { files, names } = namedTones("audio.tracks.move");
	const [first, second, third] = names;
	const tool = await openFiles(...files);
	await tool.run("track.move-top", { track: 2 });
	expect(trackNames(tool)).toEqual([third, first, second]);
	await tool.run("track.move-down", { track: 0 });
	expect(trackNames(tool)).toEqual([first, third, second]);
});

test("audio.tracks.drag", async () => {
	const { files, names } = namedTones("audio.tracks.drag");
	const [first, second, third] = names;
	const tool = await openFiles(...files);
	await tool.run("track.move", { track: 2, to: 0 });
	expect(trackNames(tool)).toEqual([third, first, second]);
});

test("audio.tracks.remove", async () => {
	const { files, names } = namedTones("audio.tracks.remove");
	const tool = await openFiles(...files);
	await tool.run("track.select", { track: 0 });
	await tool.run("track.select", { track: 2, mode: "toggle" });
	expect(selectedTracks(tool)).toEqual([0, 2]);
	await tool.run("tracks.remove");
	expect(trackNames(tool)).toEqual([names[1]]);
	await tool.run("track.delete", { track: 0 });
	expect(trackNames(tool)).toEqual([]);
});

test("audio.tracks.empty-area", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tracks.add-stereo");
	expect(trackNames(tool)).toEqual(["tone", "Audio 1"]);
	expect(waveTrack(tool, 1).channels).toBe(2);
});
