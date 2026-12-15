import { expect, test } from "vitest";
import {
	expectNear,
	expectSelection,
	hundredths,
	openEditor,
	random,
	select,
	TOLERANCE,
	wait,
} from "./support.ts";

test("audio.play-around.cut-preview", async () => {
	const values = random("audio.play-around.cut-preview");
	// A selection with a second of gap.wav before it and after it.
	const start = hundredths(values, 1, 1.4);
	const end = Math.round((start + hundredths(values, 0.3, 0.6)) * 100) / 100;
	const tool = await openEditor("gap.wav");
	await select(tool, start, end);
	await tool.run("transport.play-cut-preview");
	// Read the play head every 50 ms until 1.65 s, when playback must still run.
	const positions: number[] = [];
	for (let step = 1; step <= 33; step++) {
		await wait(tool, 0.05);
		const { state, position } = tool.state().transport;
		expect(state, `playing after ${(step * 0.05).toFixed(2)} s`).toBe("playing");
		positions.push(position);
	}
	expect(
		positions.some((at) => at < start),
		"played before the selection",
	).toBe(true);
	expect(
		positions.some((at) => at >= end),
		"played after the selection",
	).toBe(true);
	const inside = positions.filter((at) => at > start + 0.01 && at < end - 0.01);
	expect(inside, "positions inside the selection").toEqual([]);
	await wait(tool, 0.95);
	expect(tool.state().transport.state, "stopped by 2.6 s").toBe("stopped");
	expectSelection(tool, start, end);
});

test("audio.play-around.seek", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("transport.play");
	await wait(tool, 0.25);
	const before = tool.state().transport.position;
	await tool.run("transport.seek-forward");
	const { state, position } = tool.state().transport;
	expect(state).toBe("playing");
	expectNear(position - before, 1, TOLERANCE.aboutLength, "the jump in seconds");
});
