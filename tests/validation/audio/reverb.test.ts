import { isSilent, lengthSeconds, peakDb, rmsDb, sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeGap,
	openFiles,
	random,
	select,
	selectAll,
	sine,
	TOLERANCE,
	wavFile,
} from "./support.ts";

test("audio.reverb.tail", async () => {
	const gap = makeGap(random("audio.reverb.tail"));
	// The first tone and a second of the silence after it, which its reverb fills.
	const end = gap.ends + 1;
	const tool = await openFiles(gap.file);
	await select(tool, 0, end);
	await tool.run("effect.reverb");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), gap.seconds, TOLERANCE.length, "length");
	const tail = { start: gap.ends + 0.1, end: gap.ends + 0.5 };
	expect(rmsDb(audio, tail), `RMS of ${tail.start} to ${tail.end} s`).toBeGreaterThan(-50);
	const after = { start: end + 0.1, end: gap.resumes };
	expect(isSilent(audio, after), `${after.start} to ${after.end} s is silent`).toBe(true);

	// The same tone left and right: the wet sound waits for the pre-delay and has no width.
	const tone = sine(440, 0.6, 0.5);
	const wide = await openFiles(wavFile("wide.wav", tone, tone));
	await selectAll(wide);
	await wide.run("effect.reverb", { wetOnly: true, preDelay: 200, stereoWidth: 0 });
	const wet = await exported(wide);
	expect(peakDb(wet, { start: 0, end: 0.19 }), "peak during the pre-delay").toBeLessThan(-60);
	expect(rmsDb(wet, { start: 0.3, end: 0.6 }), "RMS after the pre-delay").toBeGreaterThan(-50);
	const [left = new Float32Array(), right = new Float32Array()] = wet.channels;
	expect(sameSamples(left, right, 0.001), "both sides sound the same").toBe(true);
});
