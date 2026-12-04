import { test } from "@openware/e2e";
import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, openWith, selectAll } from "./support.ts";

const LIMITER: [string, ...string[]] = ["Effect", "Volume and Compression", "Limiter"];

test("audio.limiter.ceiling", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, LIMITER, { "Threshold (dB)": -12, "Make-up target (dB)": -12 });
	const audio = await exportAudio(page, tool);
	const lastHalf = peakDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expectNear(lastHalf, -12, 0.3, "peak of the last half second");
});

test("audio.limiter.make-up", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await applyEffect(tool, LIMITER, { "Threshold (dB)": -10 });
	expectNear(peakDb(await exportAudio(page, tool)), -1, 0.3, "peak");
});
