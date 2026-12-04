import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	exported,
	importLabels,
	labelSpans,
	openEditor,
	selectAll,
	selectedTracks,
	TOLERANCE,
} from "./support.ts";

/** tone.wav and labels.txt imported, with every track selected. */
async function toneWithLabels(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await importLabels(tool);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	await selectAll(tool);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	return tool;
}

test("audio.labeled-audio.delete", async () => {
	const tool = await toneWithLabels();
	await tool.run("edit.labeled-delete");
	expectNear(lengthSeconds(await exported(tool)), 0.7, TOLERANCE.length, "length");
});

test("audio.labeled-audio.silence", async () => {
	const tool = await toneWithLabels();
	await tool.run("edit.labeled-silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.5, end: 0.8 }), "0.5 to 0.8 s is silent").toBe(true);
});
