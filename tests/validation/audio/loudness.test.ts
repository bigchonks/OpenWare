import { integratedLoudness, rmsDb } from "@openware/e2e/audio";
import { test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.loudness.lufs", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.loudness-normalization");
	const audio = await exported(tool);
	expectNear(integratedLoudness(audio, true), -23, 0.5, "integrated loudness (LUFS)");
});

test("audio.loudness.rms", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.loudness-normalization", { normalize: "rms", target: -20 });
	expectNear(rmsDb(await exported(tool)), -20, TOLERANCE.level, "RMS");
});
