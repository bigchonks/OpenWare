import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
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

test("audio.compressor.ratio", async () => {
	const tone = makeTone(random("audio.compressor.ratio"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.compressor", { threshold: -20, ratio: 4 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const lastHalf = rmsDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expect(lastHalf, "RMS of the last half second").toBeGreaterThanOrEqual(-20);
	expect(lastHalf, "RMS of the last half second").toBeLessThanOrEqual(-15);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(db(tone.amplitude) + 0.02);
});

test("audio.compressor.make-up", async () => {
	const values = random("audio.compressor.make-up");
	const tone = makeTone(values, { amplitude: values.int(250, 500) / 1000 });
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.compressor", { threshold: 0, makeUpGain: 6 });
	expectNear(peakDb(await exported(tool)), db(tone.amplitude) + 6, TOLERANCE.aboutLevel, "peak");
});
