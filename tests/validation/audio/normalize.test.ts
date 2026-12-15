import { isSilent, lengthSeconds, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	exported,
	makeStereo,
	makeTone,
	openFiles,
	random,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.normalize.peak", async () => {
	const tone = makeTone(random("audio.normalize.peak"));
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.normalize");
	const audio = await exported(tool);
	// The normalized tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -1, TOLERANCE.level, "peak");
});

test("audio.normalize.channels", async () => {
	const values = random("audio.normalize.channels");
	const stereo = makeStereo(values);
	const peakAmplitude = values.int(-6, -1);
	const tool = await openFiles(stereo.file);
	await selectAll(tool);
	await tool.run("effect.normalize", { peakAmplitude, normalizeStereoChannelsIndependently: true });
	const audio = await exported(tool);
	expect(audio.channels).toHaveLength(2);
	expectNear(peakDb(audio, "whole", 0), peakAmplitude, TOLERANCE.level, "left peak");
	expect(isSilent(audio, "whole", 1), "the right channel is silent").toBe(true);
});
