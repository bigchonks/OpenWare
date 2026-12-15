import { expect, test } from "vitest";
import {
	db,
	type Editor,
	expectNear,
	expectSelection,
	hundredths,
	makeGap,
	makeTone,
	openEditor,
	openFiles,
	random,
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
	const tone = makeTone(random("audio.playback.play"));
	const tool = await openFiles(tone.file);
	await tool.run("transport.play");
	expect(transport(tool).state).toBe("playing");
	const first = transport(tool).position;
	await wait(tool, 0.5);
	expect(transport(tool).state).toBe("playing");
	expect(transport(tool).position, "the audio position advances").toBeGreaterThan(first);
	await wait(tool, tone.seconds - 0.55);
	const near = tone.seconds - 0.1;
	expect(transport(tool).position, "playback reaches the project's end").toBeGreaterThan(near);
	await wait(tool, 0.55);
	expect(transport(tool).state, `stopped within ${tone.seconds + 0.5} s`).toBe("stopped");
});

test("audio.playback.sound", async () => {
	const tone = makeTone(random("audio.playback.sound"));
	const tool = await openFiles(tone.file);
	expect(transport(tool).output, "nothing is sent before playback").toEqual([]);
	await tool.run("transport.play");
	await wait(tool, 0.5);
	const sent = transport(tool).output;
	expect(sent.length, "channels sent to the playback device while playing").toBeGreaterThan(0);
	for (const peak of sent) {
		const level = db(tone.amplitude);
		expectNear(peak, level, TOLERANCE.aboutLevel, "peak sent to the playback device");
	}
	await wait(tool, tone.seconds);
	expect(transport(tool).state).toBe("stopped");
	await wait(tool, 0.2);
	expect(transport(tool).output, "nothing is sent once playback has stopped").toEqual([]);
});

test("audio.playback.selection", async () => {
	const values = random("audio.playback.selection");
	const gap = makeGap(values);
	const start = hundredths(values, 0.8, 1.5);
	const end = Math.round((start + hundredths(values, 0.45, 0.6)) * 100) / 100;
	const tool = await openFiles(gap.file);
	await select(tool, start, end);
	await tool.run("transport.play");
	await wait(tool, 0.2);
	expectPlayingWithin(tool, start, end);
	await wait(tool, 0.2);
	expectPlayingWithin(tool, start, end);
	await wait(tool, 0.6);
	expect(transport(tool).state, "stopped after the selection's length").toBe("stopped");
});

test("audio.playback.set-cursor", async () => {
	const values = random("audio.playback.set-cursor");
	const gap = makeGap(values);
	const played = hundredths(values, 0.6, 1.4);
	const tool = await openFiles(gap.file);
	await tool.run("transport.play");
	await wait(tool, played);
	await tool.run("transport.play-set-cursor");
	expect(transport(tool).state).toBe("stopped");
	const { start } = tool.state().selection;
	expect(start).toBeGreaterThanOrEqual(played - 0.2);
	expect(start).toBeLessThanOrEqual(played + 0.5);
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
	const values = random("audio.playback.ends");
	const gap = makeGap(values);
	const tool = await openFiles(gap.file);
	await setCursor(tool, hundredths(values, 0.2, gap.seconds - 0.2));
	await tool.run("cursor.project-end");
	expectSelection(tool, gap.seconds, gap.seconds);
	await tool.run("select.to-project-start");
	expectSelection(tool, 0, gap.seconds);
});
