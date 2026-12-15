import {
	lengthSeconds,
	longestRunAtPeak,
	peakDb,
	zeroCrossingFrequency,
} from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeClipped,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.clip-fix.peaks", async () => {
	const clipped = makeClipped(random("audio.clip-fix.peaks"));
	const tool = await openFiles(clipped.file);
	await selectAll(tool);
	await tool.run("effect.clip-fix");
	const audio = await exported(tool);
	// The repaired tone is the one drawn for the run: as long, at the same frequency.
	expectNear(lengthSeconds(audio), clipped.seconds, TOLERANCE.length, "length");
	const { frequency } = clipped;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-9);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-3);
	expect(longestRunAtPeak(audio), "longest run at the peak").toBeLessThan(3);
});
