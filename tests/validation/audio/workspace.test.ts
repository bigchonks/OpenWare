import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectNear,
	importAudio,
	openEditor,
	problemAfter,
	TOLERANCE,
	trackNames,
	waveform,
	waveTrack,
} from "./support.ts";

test("audio.workspace.import", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "tone.wav");
	expect(trackNames(tool)).toEqual(["tone"]);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	expect(waveTrack(tool).selected).toBe(false);
	const { view, transport } = tool.state();
	expectNear(view.start, 0, TOLERANCE.time, "Timeline start");
	expectNear(view.end, 1, TOLERANCE.time, "Timeline end");
	expect(transport.state).toBe("stopped");
});

test("audio.workspace.start", async () => {
	const tool = await emptyEditor();
	await importAudio(tool, "gap.wav");
	expect(trackNames(tool)).toEqual(["gap"]);
	expect(clipSpans(tool)).toEqual(["gap, 0.000 to 3.000 s"]);
});

test("audio.workspace.several", async () => {
	const tool = await openEditor("tone.wav");
	await importAudio(tool, "stereo.wav", "gap.wav");
	expect(trackNames(tool)).toEqual(["tone", "stereo", "gap"]);
	expect(waveTrack(tool, 1).channels).toBe(2);
	expect((await waveform(tool, 1)).channels, "the stereo track draws two channels").toHaveLength(2);
});

test("audio.workspace.invalid", async () => {
	const tool = await openEditor("tone.wav");
	const problem = await problemAfter(tool, () => importAudio(tool, "notes.txt"));
	expect(problem).toContain("notes.txt");
	expect(trackNames(tool)).toEqual(["tone"]);
});
