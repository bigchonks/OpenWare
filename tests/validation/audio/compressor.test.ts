import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.compressor.ratio", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.compressor", { threshold: -20, ratio: 4 });
	const audio = await exported(tool);
	const lastHalf = rmsDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expect(lastHalf, "RMS of the last half second").toBeGreaterThanOrEqual(-20);
	expect(lastHalf, "RMS of the last half second").toBeLessThanOrEqual(-15);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-6);
});

test("audio.compressor.make-up", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.compressor", { threshold: 0, makeUpGain: 6 });
	expectNear(peakDb(await exported(tool)), 0, TOLERANCE.aboutLevel, "peak");
});
