import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	type Editor,
	expectNear,
	expectSelection,
	exported,
	hundredths,
	labelSpans,
	makeTone,
	openFiles,
	random,
	select,
	selectedTracks,
	setCursor,
	spanName,
	TOLERANCE,
	type Tone,
	waveTrack,
} from "./support.ts";

/** A tone drawn from `values`, open twice, with sync-lock on. */
async function syncLocked(values: Random): Promise<{ tool: Editor; tone: Tone }> {
	const tone = makeTone(values);
	const tool = await openFiles(tone.file, tone.file);
	await tool.run("tracks.sync-lock", { on: true });
	expect(tool.state().syncLock).toBe(true);
	return { tool, tone };
}

/** A stretch before 0.45 s drawn from `values`, at least 0.1 s long. */
function early(values: Random): [number, number] {
	const start = hundredths(values, 0.1, 0.25);
	return [start, hundredths(values, start + 0.1, 0.45)];
}

/** Where the last clip of the audio track at `index` ends. */
function trackEnd(tool: Editor, index: number): number {
	return Math.max(...waveTrack(tool, index).clips.map((clip) => clip.end));
}

test("audio.sync-lock.labels", async () => {
	const values = random("audio.sync-lock.labels");
	const tone = makeTone(values);
	const [start, end] = early(values);
	const at = hundredths(values, end + 0.1, 0.85);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("label.add", { text: "L1" });
	expect(labelSpans(tool, 1)).toEqual([spanName("L1", at, at)]);
	await tool.run("tracks.sync-lock", { on: true });
	await select(tool, start, end, [0]);
	expect(selectedTracks(tool), "only the tone track is selected").toEqual([0]);
	await tool.run("edit.cut");
	const moved = at - (end - start);
	expect(labelSpans(tool, 1)).toEqual([spanName("L1", moved, moved)]);
});

test("audio.sync-lock.audio", async () => {
	const values = random("audio.sync-lock.audio");
	const { tool, tone } = await syncLocked(values);
	const [start, end] = early(values);
	await select(tool, start, end, [0]);
	expect(selectedTracks(tool), "only the first track is selected").toEqual([0]);
	await tool.run("edit.delete");
	const left = tone.seconds - (end - start);
	for (const index of [0, 1]) {
		expectNear(trackEnd(tool, index), left, TOLERANCE.time, `the end of track ${index + 1}`);
	}
	expectNear(lengthSeconds(await exported(tool)), left, TOLERANCE.length, "the length");
});

test("audio.sync-lock.select", async () => {
	const values = random("audio.sync-lock.select");
	const { tool } = await syncLocked(values);
	const [start, end] = early(values);
	await select(tool, start, end, [0]);
	await tool.run("select.sync-locked");
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, start, end);
});
