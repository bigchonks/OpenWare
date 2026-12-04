import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import { clipSpans, expectNear, exported, openEditor, select, TOLERANCE } from "./support.ts";

test("audio.remove-special.leave-gap", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.delete-leave-gap");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.750 to 1.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0.25, end: 0.75 }), "0.25 to 0.75 s is silent").toBe(true);
});

test("audio.remove-special.cut-gap", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0, 0.5);
	await tool.run("edit.cut-leave-gap");
	expect(clipSpans(tool)).toEqual(["tone, 0.500 to 1.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.5 }), "the first half is silent").toBe(true);
});

test("audio.remove-special.silence", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0, 1);
	await tool.run("edit.silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 1, TOLERANCE.length, "length");
	expect(isSilent(audio), "the file is silent").toBe(true);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
});

test("audio.remove-special.trim", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("edit.trim");
	expect(clipSpans(tool)).toEqual(["tone, 0.250 to 0.750 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 0.75, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 0.25 }), "the first 0.25 s is silent").toBe(true);
});
