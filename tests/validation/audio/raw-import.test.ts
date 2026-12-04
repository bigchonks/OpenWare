import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	type Editor,
	emptyEditor,
	expectNear,
	expectSameAudio,
	exported,
	fixture,
	fixtureAudio,
	TOLERANCE,
	trackNames,
} from "./support.ts";

/** An empty project with tone.raw imported as mono signed 16-bit little-endian PCM at `sampleRate`. */
async function importRaw(sampleRate: number): Promise<Editor> {
	const tool = await emptyEditor();
	await tool.run("file.import-raw", {
		files: [fixture("tone.raw")],
		encoding: "pcm16",
		byteOrder: "little",
		channels: 1,
		sampleRate,
	});
	expect(trackNames(tool)).toEqual(["tone"]);
	return tool;
}

test("audio.raw-import.pcm", async () => {
	const tool = await importRaw(44100);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.raw-import.rate", async () => {
	const tool = await importRaw(22050);
	const audio = await exported(tool, { rate: 44100 });
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	expectNear(zeroCrossingFrequency(audio), 220, 220 * TOLERANCE.aboutFrequency, "frequency");
});
