import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	type Editor,
	expectNear,
	expectSameAudio,
	exported,
	makeTone,
	openFiles,
	random,
	select,
	TOLERANCE,
	type Tone,
	waveTrack,
} from "./support.ts";

/** A tone drawn for `id` with Enable cut lines checked and a drawn stretch of it cut. */
async function toneCut(
	id: string,
): Promise<{ tool: Editor; tone: Tone; start: number; end: number }> {
	const values = random(id);
	const tone = makeTone(values);
	// tone.wav's 0.25 to 0.75 s, times floating point holds exactly, so that the audio after them
	// goes back to the very sample it came from.
	const [start, end] = [0.25, 0.75];
	const tool = await openFiles(tone.file);
	await tool.run("preferences.set", { enableCutLines: true });
	await select(tool, start, end);
	await tool.run("edit.cut");
	return { tool, tone, start, end };
}

const cutLines = (tool: Editor): string[] => waveTrack(tool).cutLines.map((at) => at.toFixed(3));

test("audio.cut-lines.restore", async () => {
	const { tool, tone, start, end } = await toneCut("audio.cut-lines.restore");
	expect(cutLines(tool), "the cut line").toEqual([start.toFixed(3)]);
	const last = Math.max(0, ...waveTrack(tool).clips.map((clip) => clip.end));
	expectNear(last, tone.seconds - (end - start), TOLERANCE.time, "the track's end");
	await tool.run("cut-line.restore", { track: 0, line: 0 });
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.cut-lines.remove", async () => {
	const { tool, tone, start, end } = await toneCut("audio.cut-lines.remove");
	expect(cutLines(tool), "the cut line").toEqual([start.toFixed(3)]);
	await tool.run("cut-line.remove", { track: 0, line: 0 });
	expect(cutLines(tool), "the cut lines left").toEqual([]);
	const length = tone.seconds - (end - start);
	expectNear(lengthSeconds(await exported(tool)), length, TOLERANCE.length, "length");
	// Removing the line is a step of its own: undo brings back the line and not the audio.
	await tool.run("history.undo");
	expect(cutLines(tool), "the cut line after undo").toEqual([start.toFixed(3)]);
	const last = Math.max(0, ...waveTrack(tool).clips.map((clip) => clip.end));
	expectNear(last, length, TOLERANCE.time, "the track's end after undo");
});
