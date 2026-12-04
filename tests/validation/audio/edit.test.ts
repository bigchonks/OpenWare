import { lengthSeconds, peakDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	expectNear,
	exported,
	fixtureAudio,
	openEditor,
	select,
	selectAll,
	setCursor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

test("audio.edit.delete-middle", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.delete");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 0.500 s"]);
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "length");
});

test("audio.edit.cut", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0, 0.5);
	await tool.run("edit.cut");
	await setCursor(tool, 0.5);
	await tool.run("edit.paste");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	const tone = await fixtureAudio("tone.wav");
	const half = Math.round(0.5 * tone.sampleRate);
	const first = (audio.channels[0] ?? new Float32Array()).subarray(0, half);
	const second = (tone.channels[0] ?? new Float32Array()).subarray(half, 2 * half);
	expect(sameSamples(first, second), "the first half matches tone.wav's second half").toBe(true);
});

test("audio.edit.paste-middle", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	await tool.run("edit.copy");
	await setCursor(tool, 0.5);
	await tool.run("edit.paste");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 2.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expectNear(zeroCrossingFrequency(audio), 440, 440 * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), -6.02, TOLERANCE.level, "peak");
});

test("audio.edit.nothing-selected", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("edit.cut");
	expect(tool.state().problem, "no message").toBeNull();
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
});

test("audio.edit.duplicate", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.duplicate");
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 1)).toEqual(["tone, 0.250 to 0.750 s"]);
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.000 to 1.000 s"]);
});

test("audio.edit.delete-key", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0, 0.5);
	await tool.run("edit.delete");
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "length");
});
