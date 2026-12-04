import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	detachAtSilences,
	expectNear,
	expectSameAudio,
	expectSelection,
	exported,
	fixtureAudio,
	openEditor,
	selectAll,
	setCursor,
	TOLERANCE,
} from "./support.ts";

test("audio.clips.split", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.clips.join", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.500 s", "tone, 0.500 to 1.000 s"]);
	await selectAll(tool);
	await tool.run("clip.join");
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 1.000 s"]);
});

test("audio.clips.detach", async () => {
	const tool = await openEditor("gap.wav");
	await selectAll(tool);
	await tool.run("clip.detach-at-silences");
	expect(clipSpans(tool)).toEqual(["gap, 0.000 to 0.500 s", "gap, 2.500 to 3.000 s"]);
});

test("audio.clips.delete-clip", async () => {
	const tool = await openEditor("gap.wav");
	await detachAtSilences(tool);
	await tool.run("select.clip", { track: 0, clip: 0 });
	expectSelection(tool, 0, 0.5);
	await tool.run("edit.delete");
	expect(clipSpans(tool)).toEqual(["gap, 2.500 to 3.000 s"]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 3, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: 2.5 }), "the first 2.5 s is silent").toBe(true);
});

test("audio.clips.rename", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("select.clip", { track: 0, clip: 0 });
	await tool.run("clip.rename", { name: "Intro" });
	expect(clipSpans(tool)).toEqual(["Intro, 0.000 to 1.000 s"]);
});

test("audio.clips.menu", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.25);
	await tool.run("clip.split", { track: 0, clip: 0 });
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.250 s", "tone, 0.250 to 1.000 s"]);
});
