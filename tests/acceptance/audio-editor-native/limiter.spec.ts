import { lengthSeconds, peakDb } from "@openware/e2e/audio";
import { applyEffect, expectNear, exportAudio, importEach, selectAll, test } from "./support.ts";

const LIMITER: [string, ...string[]] = ["Effect", "Volume and Compression", "Limiter"];

test("audio.limiter.ceiling", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, LIMITER, { "Threshold (dB)": -12, "Make-up target (dB)": -12 });
	const audio = await exportAudio(app);
	const lastHalf = peakDb(audio, { start: lengthSeconds(audio) - 0.5 });
	expectNear(lastHalf, -12, 0.3, "peak of the last half second");
});

test("audio.limiter.make-up", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, LIMITER, { "Threshold (dB)": -10 });
	expectNear(peakDb(await exportAudio(app)), -1, 0.3, "peak");
});
