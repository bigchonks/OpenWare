import { isSilent, lengthSeconds, onsets, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	detachAtSilences,
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	TOLERANCE,
	trackNames,
} from "./support.ts";

test("audio.clip-move.drag", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("clip.move", { track: 0, clip: 0, by: 1 });
	expect(clipSpans(tool)).toEqual(["tone, 1.000 to 2.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 1 }), "the first second is silent").toBe(true);
});

test("audio.clip-move.no-overlap", async () => {
	const tool = await openEditor("gap.wav");
	await detachAtSilences(tool);
	await tool.run("clip.move", { track: 0, clip: 1, by: -2.25 });
	expect(clipSpans(tool)).toEqual(["gap, 0.000 to 0.500 s", "gap, 0.500 to 1.000 s"]);
	expectNear(lengthSeconds(await exported(tool)), 1, TOLERANCE.length, "length");
});

test("audio.clip-move.trim", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("clip.trim", { track: 0, clip: 0, edge: "end", to: 0.5 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.500 s"]);
	expectNear(lengthSeconds(await exported(tool)), 0.5, TOLERANCE.length, "first length");
	await tool.run("clip.trim", { track: 0, clip: 0, edge: "end", to: 1 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.clip-move.stretch", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("clip.stretch", { track: 0, clip: 0, edge: "end", to: 2 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 2.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2, 2 * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	expectNear(frequency, 440, 440 * TOLERANCE.aboutFrequency, "middle-half frequency");
});

test("audio.clip-move.trim-blank", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("clip.move", { track: 0, clip: 0, by: 1 });
	expect(clipSpans(tool)).toEqual(["tone, 1.000 to 2.000 s"]);
	const audio = await exported(tool, { trimBlank: true });
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expectNear(onsets(audio)[0] ?? Number.POSITIVE_INFINITY, 0, TOLERANCE.length, "first sound");
	const frequency = zeroCrossingFrequency(audio, "first 10 %");
	expectNear(frequency, 440, 440 * TOLERANCE.frequency, "frequency of the first 10 %");
});

test("audio.clip-move.other-track", async () => {
	const tool = await openEditor("tone.wav", "tone.wav");
	await tool.run("clip.move", { track: 1, clip: 0, by: 1, onto: 0 });
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 0)).toEqual(["tone, 0.000 to 1.000 s", "tone, 1.000 to 2.000 s"]);
	expect(clipSpans(tool, 1)).toEqual([]);
});
