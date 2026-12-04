import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { exported, openEditor, selectAll } from "./support.ts";

test("audio.clip-fix.peaks", async () => {
	const tool = await openEditor("clipped.wav");
	await selectAll(tool);
	await tool.run("effect.clip-fix");
	const audio = await exported(tool);
	expect(peakDb(audio), "peak").toBeGreaterThanOrEqual(-9);
	expect(peakDb(audio), "peak").toBeLessThanOrEqual(-3);
	expect(longestRunAtPeak(audio), "longest run at the peak").toBeLessThan(3);
});
