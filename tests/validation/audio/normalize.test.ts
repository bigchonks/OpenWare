import { isSilent, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { expectNear, exported, openEditor, selectAll, TOLERANCE } from "./support.ts";

test("audio.normalize.peak", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("effect.normalize");
	expectNear(peakDb(await exported(tool)), -1, TOLERANCE.level, "peak");
});

test("audio.normalize.channels", async () => {
	const tool = await openEditor("stereo.wav");
	await selectAll(tool);
	await tool.run("effect.normalize", {
		peakAmplitude: -3,
		normalizeStereoChannelsIndependently: true,
	});
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), -3, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});
