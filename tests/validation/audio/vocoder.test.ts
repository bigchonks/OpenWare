import { isSilent, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	selectAll,
} from "./support.ts";

test("audio.vocoder.noise", async () => {
	const tool = await openEditor("stereo.wav");
	await selectAll(tool);
	await tool.run("effect.vocoder", { amplitudeOfCarrierWave: 0, amplitudeOfWhiteNoise: 100 });
	const audio = await exported(tool);
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(false);
	const strongest = strongestFrequency(audio, "whole");
	expect(strongest, "strongest frequency of the left channel").toBeGreaterThanOrEqual(300);
	expect(strongest, "strongest frequency of the left channel").toBeLessThanOrEqual(600);
});

test("audio.vocoder.mono", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	expect(await problemAfter(tool, () => tool.run("effect.vocoder"))).toMatch(/stereo/i);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});
