import { expect, test } from "vitest";
import { type Editor, expectNear, openEditor, select, TOLERANCE } from "./support.ts";

/** Expects the Timeline to read `start` to `end`. */
function expectVisible(tool: Editor, start: number, end: number): void {
	const { view } = tool.state();
	expectNear(view.start, start, TOLERANCE.time, "Timeline start");
	expectNear(view.end, end, TOLERANCE.time, "Timeline end");
}

test("audio.zoom.selection", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.25, 0.75);
	await tool.run("view.zoom-selection");
	expectVisible(tool, 0.25, 0.75);
});

test("audio.zoom.in-out", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("view.zoom-in");
	await tool.run("view.zoom-in");
	expectVisible(tool, 0, 0.25);
	await tool.run("view.zoom-out");
	expectVisible(tool, 0, 0.5);
});

test("audio.zoom.fit", async () => {
	const tool = await openEditor("gap.wav");
	for (let i = 0; i < 3; i++) await tool.run("view.zoom-in");
	expectVisible(tool, 0, 0.375);
	await tool.run("view.fit-width");
	expectVisible(tool, 0, 3);
});

test("audio.zoom.wheel", async () => {
	const tool = await openEditor("gap.wav");
	const before = tool.state().view;
	const share = (1.5 - before.start) / (before.end - before.start);
	await tool.run("view.zoom-about", { time: 1.5, steps: 1 });
	const { start, end } = tool.state().view;
	expect(end - start, "seconds shown").toBeLessThan(3);
	expect(start).toBeLessThanOrEqual(1.5);
	expect(end).toBeGreaterThanOrEqual(1.5);
	expectNear((1.5 - start) / (end - start), share, 0.01, "position of 1.5 s across the track area");
});

test("audio.zoom.collapse", async () => {
	const tool = await openEditor("tone.wav", "gap.wav");
	const heights = tool.state().tracks.map((track) => track.height);
	await tool.run("view.collapse-all");
	for (const [i, track] of tool.state().tracks.entries()) {
		expect(track.collapsed, `track ${i} is collapsed`).toBe(true);
		expect(track.height, `track ${i} is shorter`).toBeLessThan(heights[i] ?? 0);
	}
	await tool.run("view.expand-all");
	for (const [i, track] of tool.state().tracks.entries()) {
		expect(track.collapsed, `track ${i} is expanded`).toBe(false);
		expect(track.height, `track ${i} is at its former height`).toBeCloseTo(heights[i] ?? 0, 0);
	}
});
