import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	exported,
	importLabelFile,
	type Labels,
	labelNames,
	labelSpans,
	makeLabels,
	makeTone,
	openFiles,
	random,
	selectAll,
	selectedTracks,
	TOLERANCE,
	type Tone,
} from "./support.ts";

/** A tone and a label file drawn for `id`, imported, with every track selected. */
async function toneWithLabels(id: string): Promise<{ tool: Editor; tone: Tone; labels: Labels }> {
	const values = random(id);
	const [tone, labels] = [makeTone(values), makeLabels(values)];
	const tool = await openFiles(tone.file);
	await importLabelFile(tool, labels);
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels));
	await selectAll(tool);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	return { tool, tone, labels };
}

test("audio.labeled-audio.delete", async () => {
	const { tool, tone, labels } = await toneWithLabels("audio.labeled-audio.delete");
	await tool.run("edit.labeled-delete");
	// The point label holds no audio; the region label's audio goes.
	const length = tone.seconds - (labels.region.end - labels.region.start);
	expectNear(lengthSeconds(await exported(tool)), length, TOLERANCE.length, "length");
});

test("audio.labeled-audio.silence", async () => {
	const { tool, tone, labels } = await toneWithLabels("audio.labeled-audio.silence");
	await tool.run("edit.labeled-silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const { start, end } = labels.region;
	expect(isSilent(audio, { start, end }), `${start} to ${end} s is silent`).toBe(true);
});
