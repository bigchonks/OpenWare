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
	sine,
	TOLERANCE,
	wavFile,
} from "./support.ts";

test("audio.normalize.peak", async () => {
	const values = random("audio.normalize.peak");
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("effect.normalize");
	const audio = await exported(tool);
	// The normalized tone is the one drawn for the run, as long as it.
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(peakDb(audio), -1, TOLERANCE.level, "peak");
	// A tone that lies above 0.0 is centred only when the setting is on.
	const above = values.int(100, 200) / 1000;
	const samples = sine(tone.frequency, tone.seconds, tone.amplitude).map((each) => each + above);
	const raised = wavFile("raised.wav", samples);
	for (const removeDcOffset of [false, true]) {
		const other = await openFiles(raised);
		await selectAll(other);
		await other.run("effect.normalize", { removeDcOffset, normalizePeakAmplitude: false });
		const [channel = new Float32Array()] = (await exported(other)).channels;
		const middle = channel.reduce((sum, each) => sum + each, 0) / channel.length;
		expectNear(middle, removeDcOffset ? 0 : above, 0.001, `middle, with ${removeDcOffset}`);
	}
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
