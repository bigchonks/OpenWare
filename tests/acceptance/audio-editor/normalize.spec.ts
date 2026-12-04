import { expect, test } from "@openware/e2e";
import { isSilent, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const NORMALIZE: [string, ...string[]] = ["Effect", "Volume and Compression", "Normalize"];

test("audio.normalize.peak", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, NORMALIZE);
	expectNear(peakDb(await exportAudio(page, tool)), -1, TOLERANCE.level, "peak");
});

test("audio.normalize.channels", async ({ page }) => {
	const tool = await openWith(page, "stereo.wav");
	await selectAll(tool);
	await applyEffect(tool, NORMALIZE, {
		"Peak amplitude (dB)": -3,
		"Normalize stereo channels independently": true,
	});
	const audio = await exportAudio(page, tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -3, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "right channel silent").toBe(true);
});
