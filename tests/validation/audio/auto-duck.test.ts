import { peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	select,
	selectAll,
	TOLERANCE,
} from "./support.ts";

test("audio.auto-duck.duck", async () => {
	const tool = await openEditor("tone3.wav", "voice.wav");
	await select(tool, 0, 3, [0]);
	await tool.run("effect.auto-duck", { innerFadeDownLength: 0, innerFadeUpLength: 0 });
	await tool.run("track.mute", { track: 1, on: true });
	const audio = await exported(tool);
	expectNear(peakDb(audio, { start: 1.2, end: 1.8 }), -18, TOLERANCE.aboutLevel, "ducked peak");
	expectNear(peakDb(audio, { start: 0, end: 0.4 }), -6.02, TOLERANCE.level, "peak before");
	expectNear(peakDb(audio, { start: 2.6, end: 3 }), -6.02, TOLERANCE.level, "peak after");
});

test("audio.auto-duck.no-control", async () => {
	const tool = await openEditor("tone.wav");
	await selectAll(tool);
	const problem = await problemAfter(tool, () => tool.run("effect.auto-duck"));
	expect(problem).toMatch(/control track/i);
	expect(problem).toMatch(/below/i);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});
