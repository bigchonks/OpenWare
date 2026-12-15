import { lengthSeconds, peakDb, rmsDb, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	db,
	emptyEditor,
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	selectAll,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
} from "./support.ts";

/** The criterion's "within 0.2 dB". */
const SQUARE_LEVEL = 0.2;

test("audio.tone.selection", async () => {
	const values = random("audio.tone.selection");
	const tone = makeTone(values);
	const [frequency, amplitude] = [values.int(600, 1500), values.int(30, 60) / 100];
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("generate.tone", { frequency, amplitude });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), db(amplitude), TOLERANCE.level, "peak");
});

test("audio.tone.new-track", async () => {
	const duration = hundredths(random("audio.tone.new-track"), 1, 3);
	const tool = await emptyEditor();
	await tool.run("generate.tone", { duration });
	expect(trackNames(tool)).toEqual(["Tone"]);
	expect(clipSpans(tool)).toEqual([spanName("Tone", 0, duration)]);
	const audio = await exported(tool);
	expectNear(peakDb(audio), -1.94, TOLERANCE.level, "peak");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
});

test("audio.tone.insert", async () => {
	const values = random("audio.tone.insert");
	const tone = makeTone(values);
	const [at, duration] = [
		hundredths(values, 0.2, tone.seconds - 0.2),
		hundredths(values, 0.5, 1.5),
	];
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("generate.tone", { duration });
	const length = tone.seconds + duration;
	expectNear(lengthSeconds(await exported(tool)), length, TOLERANCE.length, "length");
});

test("audio.tone.square", async () => {
	const values = random("audio.tone.square");
	const tone = makeTone(values);
	const amplitude = values.int(30, 60) / 100;
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("generate.tone", { waveform: "square", amplitude });
	const audio = await exported(tool);
	expectNear(peakDb(audio), db(amplitude), SQUARE_LEVEL, "peak");
	expectNear(rmsDb(audio), db(amplitude), SQUARE_LEVEL, "RMS");
});
