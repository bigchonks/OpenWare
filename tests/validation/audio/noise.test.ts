import { bandDb, lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	db,
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.noise.white", async () => {
	const values = random("audio.noise.white");
	const tone = makeTone(values);
	const amplitude = values.int(30, 60) / 100;
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("generate.noise", { noiseType: "white", amplitude });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const peak = db(amplitude);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(peak - 0.1);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(peak + 0.02);
	// Uniform white noise has an RMS of its peak over the square root of 3.
	expectNear(rmsDb(audio), db(amplitude / Math.sqrt(3)), TOLERANCE.aboutLevel, "RMS");
});

test("audio.noise.pink", async () => {
	const tone = makeTone(random("audio.noise.pink"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("generate.noise", { noiseType: "pink" });
	const audio = await exported(tool);
	// The noise fills the selection, whose length the tone drawn for the run sets.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const lowBand = bandDb(audio, 50, 150);
	const highBand = bandDb(audio, 4950, 5050);
	expect(lowBand - highBand, "50 to 150 Hz above 4,950 to 5,050 Hz").toBeGreaterThanOrEqual(10);
});
