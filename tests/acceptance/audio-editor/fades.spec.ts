import { expect, test } from "@openware/e2e";
import { rmsDb } from "@openware/e2e/audio";
import { choose, expectNear, exportAudio, openWith, selectAll, TOLERANCE } from "./support.ts";

test("audio.fades.in", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Fading", "Fade In");
	const audio = await exportAudio(page, tool);
	expect(audio.channels[0]?.[0], "first sample").toBe(0);
	expectNear(rmsDb(audio, "first 10 %"), -33.8, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -9.5, TOLERANCE.aboutLevel, "last 10 % RMS");
});

test("audio.fades.out", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await selectAll(tool);
	await choose(tool, "Effect", "Fading", "Fade Out");
	const audio = await exportAudio(page, tool);
	expectNear(rmsDb(audio, "first 10 %"), -9.5, TOLERANCE.aboutLevel, "first 10 % RMS");
	expectNear(rmsDb(audio, "last 10 %"), -33.8, TOLERANCE.aboutLevel, "last 10 % RMS");
	expectNear(audio.channels[0]?.at(-1) ?? 1, 0, 0.001, "last sample");
});
