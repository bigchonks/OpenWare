import { type Audio, decodeAudio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import type { AudioSaveOptions } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	expectNear,
	importLabelFile,
	labelNames,
	labelSpans,
	makeGap,
	makeLabels,
	makeTone,
	openFiles,
	random,
	TOLERANCE,
} from "./support.ts";

/** Exports multiple files and returns them decoded, by file name without any folder. */
async function exportedFiles(tool: Editor, options: AudioSaveOptions): Promise<Map<string, Audio>> {
	const files = new Map<string, Audio>();
	for (const entry of zipEntries((await tool.save({ ...options })).bytes)) {
		files.set(entry.name.split("/").pop() ?? entry.name, await decodeAudio(entry.bytes));
	}
	return files;
}

function file(files: Map<string, Audio>, name: string): Audio {
	const audio = files.get(name);
	if (audio === undefined) throw new Error(`the export holds no ${name}`);
	return audio;
}

test("audio.multiple-export.labels", async () => {
	const values = random("audio.multiple-export.labels");
	const [tone, labels] = [makeTone(values), makeLabels(values)];
	const tool = await openFiles(tone.file);
	await importLabelFile(tool, labels);
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels));
	const files = await exportedFiles(tool, { split: "labels" });
	const { point, region } = labels;
	// A point label's file runs on to the next label.
	const lengths = {
		[point.text]: region.start - point.at,
		[region.text]: region.end - region.start,
	};
	expect([...files.keys()].sort()).toEqual([`${point.text}.wav`, `${region.text}.wav`].sort());
	for (const [text, length] of Object.entries(lengths)) {
		const audio = file(files, `${text}.wav`);
		expectNear(lengthSeconds(audio), length, TOLERANCE.length, `${text}.wav length`);
		const { frequency } = tone;
		const found = zeroCrossingFrequency(audio);
		expectNear(found, frequency, frequency * TOLERANCE.frequency, `${text}.wav frequency`);
	}
});

test("audio.multiple-export.tracks", async () => {
	const values = random("audio.multiple-export.tracks");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const tool = await openFiles(tone.file, gap.file);
	const files = await exportedFiles(tool, { split: "tracks" });
	expect([...files.keys()].sort()).toEqual(["gap.wav", "tone.wav"]);
	const [toneLength, gapLength] = [
		lengthSeconds(file(files, "tone.wav")),
		lengthSeconds(file(files, "gap.wav")),
	];
	expectNear(toneLength, tone.seconds, TOLERANCE.length, "tone.wav length");
	expectNear(gapLength, gap.seconds, TOLERANCE.length, "gap.wav length");
});
