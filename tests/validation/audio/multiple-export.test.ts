import { type Audio, decodeAudio, lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { zipEntries } from "@openware/e2e/documents";
import { expect, test } from "vitest";
import type { AudioSaveOptions } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	expectNear,
	importLabels,
	labelSpans,
	openEditor,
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
	const tool = await openEditor("tone.wav");
	await importLabels(tool);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	const files = await exportedFiles(tool, { split: "labels" });
	expect([...files.keys()].sort()).toEqual(["Intro.wav", "Verse.wav"]);
	for (const name of ["Intro.wav", "Verse.wav"]) {
		const audio = file(files, name);
		expectNear(lengthSeconds(audio), 0.3, TOLERANCE.length, `${name} length`);
		expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, `${name} frequency`);
	}
});

test("audio.multiple-export.tracks", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	const files = await exportedFiles(tool, { split: "tracks" });
	expect([...files.keys()].sort()).toEqual(["gap.wav", "tone.wav"]);
	expectNear(lengthSeconds(file(files, "tone.wav")), 1, TOLERANCE.length, "tone.wav length");
	expectNear(lengthSeconds(file(files, "gap.wav")), 3, TOLERANCE.length, "gap.wav length");
});
