import { integratedLoudness, lengthSeconds, rmsDb } from "@openware/e2e/audio";
import { test } from "vitest";
import {
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.loudness.lufs", async () => {
	const values = random("audio.loudness.lufs");
	// The second tone holds only two of the 400 ms blocks loudness is measured over.
	for (const tone of [
		makeTone(values),
		makeTone(values, { seconds: hundredths(values, 0.5, 0.58) }),
	]) {
		const tool = await openFiles(tone.file);
		await selectAll(tool);
		await tool.run("effect.loudness-normalization");
		const audio = await exported(tool);
		// The normalized tone is the one drawn for the run, as long as it.
		expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
		expectNear(integratedLoudness(audio, true), -23, 0.5, "integrated loudness (LUFS)");
	}
});

test("audio.loudness.rms", async () => {
	const values = random("audio.loudness.rms");
	const tone = makeTone(values);
	const target = values.int(-24, -16);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.loudness-normalization", { normalize: "rms", target });
	expectNear(rmsDb(await exported(tool)), target, TOLERANCE.level, "RMS");
});
