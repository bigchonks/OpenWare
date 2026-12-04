import { clippedSamples, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	expectNear,
	expectSameAudio,
	exported,
	fixtureAudio,
	openEditor,
	problemAfter,
	select,
	TOLERANCE,
} from "./support.ts";

test("audio.draw.zoom-message", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tool.draw");
	expect(tool.state().tool, "Draw Tool reads as pressed").toBe("draw");
	// A height that would change the sample if the click drew.
	const draw = () => tool.run("track.draw", { track: 0, time: 0.5, value: 0.9 });
	const problem = await problemAfter(tool, draw);
	expect(problem).toMatch(/zoom in/i);
	expect(problem).toMatch(/sample/i);
	expectSameAudio(await exported(tool), await fixtureAudio("tone.wav"));
});

test("audio.draw.sample", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.5, 0.501);
	await tool.run("view.zoom-selection");
	const { start, end } = tool.state().view;
	expectNear(start, 0.5, 0.00005, "Timeline start");
	expectNear(end, 0.501, 0.00005, "Timeline end");
	await tool.run("tool.draw");
	await tool.run("track.draw", { track: 0, time: 0.5005, value: 1 });
	const audio = await exported(tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "the peak");
	expect(clippedSamples(audio), "samples at full scale").toBe(1);
});
