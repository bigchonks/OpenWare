import { lengthSeconds, longestRunAtPeak, peakDb } from "@openware/e2e/audio";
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

test("audio.distortion.hard-clip", async () => {
	const values = random("audio.distortion.hard-clip");
	const tone = makeTone(values);
	// At least 1.5 dB below the tone's peak, so that every peak is clipped.
	const clippingLevel = values.int(-16, -12);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.distortion", {
		distortionType: "hard-clipping",
		clippingLevel,
		makeUpGain: 0,
	});
	const audio = await exported(tool);
	// The clipped tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), clippingLevel, TOLERANCE.aboutLevel, "peak");
	expect(longestRunAtPeak(audio), "longest run at the peak").toBeGreaterThanOrEqual(3);
});
