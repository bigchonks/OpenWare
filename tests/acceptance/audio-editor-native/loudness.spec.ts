import { integratedLoudness, rmsDb } from "@openware/e2e/audio";
import {
	applyEffect,
	expectNear,
	exportAudio,
	importEach,
	selectAll,
	TOLERANCE,
	test,
} from "./support.ts";

const LOUDNESS_NORMALIZATION: [string, ...string[]] = [
	"Effect",
	"Volume and Compression",
	"Loudness Normalization",
];

test("audio.loudness.lufs", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, LOUDNESS_NORMALIZATION);
	const audio = await exportAudio(app);
	expectNear(integratedLoudness(audio, true), -23, 0.5, "integrated loudness (LUFS)");
});

test("audio.loudness.rms", async ({ app }) => {
	await importEach(app, "tone.wav");
	await selectAll(app);
	await applyEffect(app, LOUDNESS_NORMALIZATION, { Normalize: "RMS", Target: -20 });
	const audio = await exportAudio(app);
	expectNear(rmsDb(audio), -20, TOLERANCE.level, "RMS (dBFS)");
});
