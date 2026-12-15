import { lengthSeconds, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	type Editor,
	emptyEditor,
	expectNear,
	expectSameAudio,
	exported,
	makeTone,
	random,
	TOLERANCE,
	type Tone,
	trackNames,
} from "./support.ts";

/**
 * An empty project with a tone drawn for `id` imported from tone.raw, its samples without a
 * header as tone.raw is made, as mono signed 16-bit little-endian PCM at `sampleRate`.
 */
async function importRaw(id: string, sampleRate: number): Promise<{ tool: Editor; tone: Tone }> {
	const tone = makeTone(random(id));
	const raw = { name: "tone.raw", bytes: tone.file.bytes.slice(44) };
	const tool = await emptyEditor();
	await tool.run("file.import-raw", {
		files: [raw],
		encoding: "pcm16",
		byteOrder: "little",
		channels: 1,
		sampleRate,
	});
	expect(trackNames(tool)).toEqual(["tone"]);
	return { tool, tone };
}

test("audio.raw-import.pcm", async () => {
	const { tool, tone } = await importRaw("audio.raw-import.pcm", 44100);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.raw-import.rate", async () => {
	const { tool, tone } = await importRaw("audio.raw-import.rate", 22050);
	const audio = await exported(tool, { rate: 44100 });
	const length = 2 * tone.seconds;
	expectNear(lengthSeconds(audio), length, length * TOLERANCE.aboutLength, "length");
	const frequency = tone.frequency / 2;
	expectNear(
		zeroCrossingFrequency(audio),
		frequency,
		frequency * TOLERANCE.aboutFrequency,
		"frequency",
	);
});
