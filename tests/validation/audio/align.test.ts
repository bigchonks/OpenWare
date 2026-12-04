import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	openEditor,
	selectAll,
	selectedTracks,
	setCursor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

test("audio.align.end-to-end", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await selectAll(tool);
	await tool.run("tracks.align-end-to-end");
	expect(clipSpans(tool, 1)).toEqual(["tone, 1.000 to 2.000 s"]);
	expectNear(lengthSeconds(await exported(tool)), 2, TOLERANCE.length, "the length");
});

test("audio.align.to-cursor", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	await setCursor(tool, 0.5, [0, 1]);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	await tool.run("tracks.align-start-to-cursor");
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.500 to 1.500 s"]);
	expect(clipSpans(tool, 1)).toEqual(["gap, 0.500 to 3.500 s"]);
});

test("audio.align.sort", async () => {
	const tool = await openEditor("tone.wav", "stereo.wav", "gap.wav");
	await tool.run("tracks.sort-by-name");
	expect(trackNames(tool)).toEqual(["gap", "stereo", "tone"]);
});
