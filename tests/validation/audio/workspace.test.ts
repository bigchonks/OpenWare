import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectNear,
	importFiles,
	makeGap,
	makeStereo,
	makeTone,
	openFiles,
	problemAfter,
	random,
	spanName,
	TOLERANCE,
	trackNames,
	waveform,
	waveTrack,
	word,
} from "./support.ts";

test("audio.workspace.import", async () => {
	const tone = makeTone(random("audio.workspace.import"));
	const tool = await emptyEditor();
	await importFiles(tool, tone.file);
	expect(trackNames(tool)).toEqual(["tone"]);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	expect(waveTrack(tool).selected).toBe(false);
	const { view, transport } = tool.state();
	expectNear(view.start, 0, TOLERANCE.time, "Timeline start");
	expectNear(view.end, tone.seconds, TOLERANCE.time, "Timeline end");
	expect(transport.state).toBe("stopped");
});

test("audio.workspace.start", async () => {
	const gap = makeGap(random("audio.workspace.start"));
	const tool = await emptyEditor();
	await importFiles(tool, gap.file);
	expect(trackNames(tool)).toEqual(["gap"]);
	expect(clipSpans(tool)).toEqual([spanName("gap", 0, gap.seconds)]);
});

test("audio.workspace.several", async () => {
	const values = random("audio.workspace.several");
	const [tone, stereo, gap] = [makeTone(values), makeStereo(values), makeGap(values)];
	const tool = await openFiles(tone.file);
	await importFiles(tool, stereo.file, gap.file);
	expect(trackNames(tool)).toEqual(["tone", "stereo", "gap"]);
	expect(waveTrack(tool, 1).channels).toBe(2);
	expect((await waveform(tool, 1)).channels, "the stereo track draws two channels").toHaveLength(2);
});

test("audio.workspace.invalid", async () => {
	const values = random("audio.workspace.invalid");
	const tone = makeTone(values);
	const notes = {
		name: `${word(values)}.txt`,
		bytes: new TextEncoder().encode("Plain text, not audio.\n"),
	};
	const tool = await openFiles(tone.file);
	const problem = await problemAfter(tool, () => importFiles(tool, notes));
	expect(problem).toContain(notes.name);
	expect(trackNames(tool)).toEqual(["tone"]);
});
