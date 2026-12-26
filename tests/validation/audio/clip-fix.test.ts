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
	const values = random("audio.clip-fix.peaks");
	const clipped = makeClipped(values);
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
	// The reduction is in dB: a larger one lowers the same repair by the difference from the default.
	const reduction = values.int(-24, -18);
	const lower = await openFiles(clipped.file);
	await selectAll(lower);
	await lower.run("effect.clip-fix", { reduceAmplitudeToAllowForRestoredPeaks: reduction });
	const lowered = peakDb(await exported(lower));
	expectNear(lowered, peakDb(audio) + reduction + 9, TOLERANCE.level, "peak, reduced further");
});
