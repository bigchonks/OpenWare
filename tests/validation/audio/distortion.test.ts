import { longestRunAtPeak, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.distortion.hard-clip", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.distortion", {
		distortionType: "hard-clipping",
		clippingLevel: -12,
		makeUpGain: 0,
	});
	const audio = await exported(tool);
	expectNear(peakDb(audio), -12, TOLERANCE.aboutLevel, "peak");
	expect(longestRunAtPeak(audio), "longest run at the peak").toBeGreaterThanOrEqual(3);
});
