import { isSilent, lengthSeconds, strongestFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeStereo,
	makeTone,
	openFiles,
	problemAfter,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.vocoder.noise", async () => {
	const values = random("audio.vocoder.noise");
	const stereo = makeStereo(values, { seconds: hundredths(values, 0.8, 1) });
	const tool = await openFiles(stereo.file);
	await selectAll(tool);
	await tool.run("effect.vocoder", { amplitudeOfCarrierWave: 0, amplitudeOfWhiteNoise: 100 });
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), stereo.seconds, TOLERANCE.length, "length");
	expect(isSilent(audio, "whole", 0), "the left channel is silent").toBe(false);
	// The noise takes the tone's band: from 300 to 600 Hz for tone.wav's 440 Hz.
	const strongest = strongestFrequency(audio, "whole");
	const { frequency } = stereo;
	expect(strongest, "strongest frequency of the left channel").toBeGreaterThanOrEqual(
		(300 / 440) * frequency,
	);
	expect(strongest, "strongest frequency of the left channel").toBeLessThanOrEqual(
		(600 / 440) * frequency,
	);
});

test("audio.vocoder.mono", async () => {
	const tone = makeTone(random("audio.vocoder.mono"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	expect(await problemAfter(tool, () => tool.run("effect.vocoder"))).toMatch(/stereo/i);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});
