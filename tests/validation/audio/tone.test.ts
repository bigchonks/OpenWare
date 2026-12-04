import { lengthSeconds, peakDb, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	emptyEditor,
	expectNear,
	exported,
	openEditor,
	selectAll,
	setCursor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

/** The criterion's "within 0.2 dB". */
const SQUARE_LEVEL = 0.2;

test("audio.tone.selection", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("generate.tone", { frequency: 1000, amplitude: 0.5 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 1000, 1000 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.tone.new-track", async () => {
	const tool = await emptyEditor();
	await tool.run("generate.tone", { duration: 2 });
	expect(trackNames(tool)).toEqual(["Tone"]);
	expect(clipSpans(tool)).toEqual(["Tone, 0.000 to 2.000 s"]);
	const audio = await exported(tool);
	expectNear(peakDb(audio), -1.94, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.tone.insert", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("generate.tone", { duration: 1 });
	expectNear(lengthSeconds(await exported(tool)), 2, TOLERANCE.length, "length");
});

test("audio.tone.square", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("generate.tone", { waveform: "square", amplitude: 0.5 });
	const audio = await exported(tool);
	expectNear(peakDb(audio), -6.02, SQUARE_LEVEL, "peak");
	expectNear(rmsDb(audio), -6.02, SQUARE_LEVEL, "RMS");
});
