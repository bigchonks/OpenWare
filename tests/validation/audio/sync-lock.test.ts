import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	expectSelection,
	exported,
	labelSpans,
	openEditor,
	select,
	selectedTracks,
	setCursor,
	TOLERANCE,
	waveTrack,
} from "./support.ts";

/** The audio editor with the named files open and sync-lock on. */
async function syncLocked(...names: string[]): Promise<Editor> {
	const tool = await openEditor(...names);
	await tool.run("tracks.sync-lock", { on: true });
	expect(tool.state().syncLock).toBe(true);
	return tool;
}

/** Where the last clip of the audio track at `index` ends. */
function trackEnd(tool: Editor, index: number): number {
	return Math.max(...waveTrack(tool, index).clips.map((clip) => clip.end));
}

test("audio.sync-lock.labels", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.8);
	await tool.run("label.add", { text: "L1" });
	expect(labelSpans(tool, 1)).toEqual(["L1, 0.800 s"]);
	await tool.run("tracks.sync-lock", { on: true });
	await select(tool, 0.2, 0.4, [0]);
	expect(selectedTracks(tool), "only the tone track is selected").toEqual([0]);
	await tool.run("edit.cut");
	expect(labelSpans(tool, 1)).toEqual(["L1, 0.600 s"]);
});

test("audio.sync-lock.audio", async () => {
	const tool = await syncLocked("tone.wav", "tone.wav");
	await select(tool, 0.2, 0.4, [0]);
	expect(selectedTracks(tool), "only the first track is selected").toEqual([0]);
	await tool.run("edit.delete");
	for (const index of [0, 1]) {
		expectNear(trackEnd(tool, index), 0.8, TOLERANCE.time, `the end of track ${index + 1}`);
	}
	expectNear(lengthSeconds(await exported(tool)), 0.8, TOLERANCE.length, "the length");
});

test("audio.sync-lock.select", async () => {
	const tool = await syncLocked("tone.wav", "tone.wav");
	await select(tool, 0.2, 0.4, [0]);
	await tool.run("select.sync-locked");
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, 0.2, 0.4);
});
