import { bandDb, peakDb, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.noise.white", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("generate.noise", { noiseType: "white", amplitude: 0.5 });
	const audio = await exported(tool);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-6.1);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-6);
	expectNear(rmsDb(audio), -10.8, TOLERANCE.aboutLevel, "RMS");
});

test("audio.noise.pink", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("generate.noise", { noiseType: "pink" });
	const audio = await exported(tool);
	const lowBand = bandDb(audio, 50, 150);
	const highBand = bandDb(audio, 4950, 5050);
	expect(lowBand - highBand, "50 to 150 Hz above 4,950 to 5,050 Hz").toBeGreaterThanOrEqual(10);
});
