import { expect, test } from "vitest";
import { expectNear, expectSelection, openEditor, select, TOLERANCE, wait } from "./support.ts";

test("audio.play-around.cut-preview", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 1, 1.5);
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
		positions.some((at) => at < 1),
		"played before the selection",
	).toBe(true);
	expect(
		positions.some((at) => at >= 1.5),
		"played after the selection",
	).toBe(true);
	const inside = positions.filter((at) => at > 1.01 && at < 1.49);
	expect(inside, "positions inside the selection").toEqual([]);
	await wait(tool, 0.95);
	expect(tool.state().transport.state, "stopped by 2.6 s").toBe("stopped");
	expectSelection(tool, 1, 1.5);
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
