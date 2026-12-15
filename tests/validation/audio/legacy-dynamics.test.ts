import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.legacy-dynamics.compressor", async () => {
	const tone = makeTone(random("audio.legacy-dynamics.compressor"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.legacy-compressor");
	const audio = await exported(tool);
	// The compressed tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-0.5);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(0);
});

test("audio.legacy-dynamics.limiter", async () => {
	const values = random("audio.legacy-dynamics.limiter");
	// Limit to (dB) goes from -10 to 0: the tone is at least 2 dB louder than any limit drawn.
	const tone = makeTone(values, { amplitude: values.int(500, 600) / 1000 });
	const limitTo = values.int(-10, -8);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.legacy-limiter", { type: "hard-limit", limitTo });
	const audio = await exported(tool);
	expectNear(peakDb(audio), limitTo, TOLERANCE.aboutLevel, "peak");
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(limitTo + 0.1);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
});
