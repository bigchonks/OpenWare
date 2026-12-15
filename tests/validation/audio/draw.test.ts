import { clippedSamples, peakDb } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	decoded,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeTone,
	openFiles,
	problemAfter,
	RATE,
	random,
	select,
	TOLERANCE,
} from "./support.ts";

test("audio.draw.zoom-message", async () => {
	const values = random("audio.draw.zoom-message");
	const tone = makeTone(values);
	const time = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await tool.run("tool.draw");
	expect(tool.state().tool, "Draw Tool reads as pressed").toBe("draw");
	// A height that would change the sample if the click drew.
	const draw = () => tool.run("track.draw", { track: 0, time, value: 0.9 });
	const problem = await problemAfter(tool, draw);
	expect(problem).toMatch(/zoom in/i);
	expect(problem).toMatch(/sample/i);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.draw.sample", async () => {
	const values = random("audio.draw.sample");
	const tone = makeTone(values);
	const start = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, start, start + 0.001);
	await tool.run("view.zoom-selection");
	const view = tool.state().view;
	expectNear(view.start, start, 0.00005, "Timeline start");
	expectNear(view.end, start + 0.001, 0.00005, "Timeline end");
	await tool.run("tool.draw");
	await tool.run("track.draw", { track: 0, time: start + 0.0005, value: 1 });
	const audio = await exported(tool);
	expectNear(peakDb(audio), 0, TOLERANCE.level, "the peak");
	expect(clippedSamples(audio), "samples at full scale").toBe(1);
	const drawn = (audio.channels[0] ?? new Float32Array()).findIndex(
		(sample) => sample >= 32767 / 32768,
	);
	expectNear(drawn, (start + 0.0005) * RATE, 1, "the sample at full scale");
});
