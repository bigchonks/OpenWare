import { isSilent, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, makeGap, openFiles, random, select, TOLERANCE } from "./support.ts";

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
});
