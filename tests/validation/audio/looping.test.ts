import { expect, test } from "vitest";
import { type Editor, openEditor, select, wait } from "./support.ts";

/** Expects playback to be running with the play head between two times. */
function expectLoopingWithin(tool: Editor, start: number, end: number): void {
	const { transport } = tool.state();
	expect(transport.looping, "Enable Looping reads as pressed").toBe(true);
	expect(transport.state).toBe("playing");
	expect(transport.position, "audio position").toBeGreaterThanOrEqual(start - 0.001);
	expect(transport.position, "audio position").toBeLessThanOrEqual(end + 0.001);
}

test("audio.looping.selection", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 1, 1.5);
	await tool.run("transport.loop-to-selection");
	await tool.run("transport.play");
	await wait(tool, 1.5);
	expectLoopingWithin(tool, 1, 1.5);
});

test("audio.looping.timeline", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("transport.loop-region", { start: 0.5, end: 1 });
	await tool.run("transport.play");
	await wait(tool, 1);
	expectLoopingWithin(tool, 0.5, 1);
});

test("audio.looping.clear", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 0.5, 1);
	await tool.run("transport.loop-to-selection");
	await tool.run("cursor.project-start");
	expect(tool.state().transport.looping).toBe(true);
	await tool.run("transport.clear-loop");
	await tool.run("transport.play");
	expect(tool.state().transport.looping, "Enable Looping no longer reads as pressed").toBe(false);
	await wait(tool, 2.6);
	expect(tool.state().transport.state).toBe("playing");
	expect(tool.state().transport.position, "playback runs past the loop").toBeGreaterThan(2.5);
	await wait(tool, 0.6);
	expect(tool.state().transport.state, "playback stops at 3.0 s").toBe("stopped");
});
