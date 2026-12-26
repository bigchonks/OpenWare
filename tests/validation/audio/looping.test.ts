import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	type Editor,
	expectNear,
	hundredths,
	makeGap,
	openFiles,
	random,
	select,
	TOLERANCE,
	wait,
} from "./support.ts";

/** Expects playback to be running in a loop from `start` to `end`, with the play head inside it. */
function expectLoopingWithin(tool: Editor, start: number, end: number): void {
	const { transport } = tool.state();
	expect(transport.looping, "Enable Looping reads as pressed").toBe(true);
	expectNear(transport.loop?.start ?? Number.NaN, start, TOLERANCE.time, "the loop's start");
	expectNear(transport.loop?.end ?? Number.NaN, end, TOLERANCE.time, "the loop's end");
	expect(transport.state).toBe("playing");
	expect(transport.position, "audio position").toBeGreaterThanOrEqual(start - 0.001);
	expect(transport.position, "audio position").toBeLessThanOrEqual(end + 0.001);
}

/** A loop drawn from `values` that starts in the first second and is 0.3 to 0.6 s long. */
function loop(values: Random): [number, number] {
	const start = hundredths(values, 0.3, 0.9);
	return [start, Math.round((start + hundredths(values, 0.3, 0.6)) * 100) / 100];
}

test("audio.looping.selection", async () => {
	const values = random("audio.looping.selection");
	const [gap, [start, end]] = [makeGap(values), loop(values)];
	const tool = await openFiles(gap.file);
	await select(tool, start, end);
	await tool.run("transport.loop-to-selection");
	await tool.run("transport.play");
	await wait(tool, 1.5);
	expectLoopingWithin(tool, start, end);
});

test("audio.looping.timeline", async () => {
	const values = random("audio.looping.timeline");
	const [gap, [start, end]] = [makeGap(values), loop(values)];
	const tool = await openFiles(gap.file);
	await tool.run("transport.loop-region", { start, end });
	await tool.run("transport.play");
	await wait(tool, 1);
	expectLoopingWithin(tool, start, end);
});

test("audio.looping.clear", async () => {
	const values = random("audio.looping.clear");
	const [gap, [start, end]] = [makeGap(values), loop(values)];
	const tool = await openFiles(gap.file);
	await select(tool, start, end);
	await tool.run("transport.loop-to-selection");
	await tool.run("cursor.project-start");
	expect(tool.state().transport.looping).toBe(true);
	await tool.run("transport.clear-loop");
	await tool.run("transport.play");
	expect(tool.state().transport.looping, "Enable Looping no longer reads as pressed").toBe(false);
	await wait(tool, gap.seconds - 0.4);
	expect(tool.state().transport.state).toBe("playing");
	expect(tool.state().transport.position, "playback runs past the loop").toBeGreaterThan(
		gap.seconds - 0.5,
	);
	await wait(tool, 0.6);
	expect(tool.state().transport.state, `playback stops at ${gap.seconds} s`).toBe("stopped");
});
