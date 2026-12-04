import { expect, test } from "@openware/e2e";
import { lengthSeconds, peakDb, rmsDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

const ADJUSTABLE_FADE: [string, ...string[]] = ["Effect", "Fading", "Adjustable Fade"];

test("audio.adjustable-fade.partial", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ADJUSTABLE_FADE, {
		"Fade Type": "Fade Up",
		"Start (or end)": 50,
		"End (or start)": 100,
	});
	const audio = await exportAudio(page, tool);
	const end = lengthSeconds(audio);
	expectNear(peakDb(audio, { start: 0, end: 0.01 }), -12, TOLERANCE.aboutLevel, "first 10 ms peak");
	expectNear(peakDb(audio, { start: end - 0.01 }), -6, TOLERANCE.aboutLevel, "last 10 ms peak");
});

test("audio.adjustable-fade.preset", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, ADJUSTABLE_FADE, { "Handy Presets (override controls)": "Linear Out" });
	const audio = await exportAudio(page, tool);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expect(Math.abs(audio.channels[0]?.at(-1) ?? Number.NaN)).toBeLessThanOrEqual(0.001);
});
