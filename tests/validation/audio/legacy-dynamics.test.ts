import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.legacy-dynamics.compressor", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.legacy-compressor");
	const audio = await exported(tool);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-0.5);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(0);
});

test("audio.legacy-dynamics.limiter", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.legacy-limiter", { type: "hard-limit", limitTo: -10 });
	const audio = await exported(tool);
	expectNear(peakDb(audio), -10, TOLERANCE.aboutLevel, "peak");
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-9.9);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
});
