import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	expectSelection,
	openEditor,
	select,
	setCursor,
	TOLERANCE,
	wait,
} from "./support.ts";

function transport(tool: Editor) {
	return tool.state().transport;
}

/** Expects playback to be running with the play head between two times. */
function expectPlayingWithin(tool: Editor, start: number, end: number): void {
	const { state, position } = transport(tool);
	expect(state).toBe("playing");
	expect(position, "audio position while playing").toBeGreaterThanOrEqual(start - 0.001);
	expect(position, "audio position while playing").toBeLessThanOrEqual(end + 0.001);
}

test("audio.playback.play", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("transport.play");
	expect(transport(tool).state).toBe("playing");
	const first = transport(tool).position;
	await wait(tool, 0.5);
	expect(transport(tool).state).toBe("playing");
	expect(transport(tool).position, "the audio position advances").toBeGreaterThan(first);
	await wait(tool, 0.45);
	expect(transport(tool).position, "playback reaches the project's end").toBeGreaterThan(0.9);
	await wait(tool, 0.55);
	expect(transport(tool).state, "stopped within 1.5 s").toBe("stopped");
});

test("audio.playback.sound", async () => {
	const tool = await openEditor("tone.wav");
	expect(transport(tool).output, "nothing is sent before playback").toEqual([]);
	await tool.run("transport.play");
	await wait(tool, 0.5);
	const sent = transport(tool).output;
	expect(sent.length, "channels sent to the playback device while playing").toBeGreaterThan(0);
	for (const peak of sent) {
		expectNear(peak, -6.02, TOLERANCE.aboutLevel, "peak sent to the playback device");
	}
	await wait(tool, 1);
	expect(transport(tool).state).toBe("stopped");
	await wait(tool, 0.2);
	expect(transport(tool).output, "nothing is sent once playback has stopped").toEqual([]);
});

test("audio.playback.selection", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 1, 1.5);
	await tool.run("transport.play");
	await wait(tool, 0.2);
	expectPlayingWithin(tool, 1, 1.5);
	await wait(tool, 0.2);
	expectPlayingWithin(tool, 1, 1.5);
	await wait(tool, 0.6);
	expect(transport(tool).state, "stopped after about half a second").toBe("stopped");
});

test("audio.playback.set-cursor", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("transport.play");
	await wait(tool, 1);
	await tool.run("transport.play-set-cursor");
	expect(transport(tool).state).toBe("stopped");
	const { start } = tool.state().selection;
	expect(start).toBeGreaterThanOrEqual(0.8);
	expect(start).toBeLessThanOrEqual(1.5);
});

test("audio.playback.pause", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("transport.play");
	await tool.run("transport.pause");
	expect(transport(tool).state).toBe("paused");
	const paused = transport(tool).position;
	await wait(tool, 1);
	expect(transport(tool).state).toBe("paused");
	expect(transport(tool).position, "audio position while paused").toBeCloseTo(paused, 3);
	await tool.run("transport.pause");
	expect(transport(tool).state).toBe("playing");
	const resumed = transport(tool).position;
	expect(resumed, "audio position on resuming").toBeGreaterThanOrEqual(paused - 0.0005);
	expect(resumed, "audio position on resuming").toBeLessThan(paused + 0.5);
	await wait(tool, 0.25);
	expect(transport(tool).position, "the audio position moves on").toBeGreaterThan(resumed);
});

test("audio.playback.ends", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 1);
	await tool.run("cursor.project-end");
	expectSelection(tool, 3, 3);
	await tool.run("select.to-project-start");
	expectSelection(tool, 0, 3);
});
