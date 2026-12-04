import { test } from "@openware/e2e";
import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const TRUNCATE: [string, ...string[]] = ["Effect", "Special", "Truncate Silence"];

test("audio.truncate-silence.default", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectAll(tool);
	await applyEffect(tool, TRUNCATE);
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 1.5, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.truncate-silence.compress", async ({ page }) => {
	const tool = await openWith(page, "gap.wav");
	await selectAll(tool);
	await applyEffect(tool, TRUNCATE, {
		Action: "Compress Excess Silence",
		"Compress to (%)": 50,
	});
	const audio = await exportAudio(page, tool);
	expectNear(lengthSeconds(audio), 2.25, 2.25 * TOLERANCE.aboutLength, "length");
});
