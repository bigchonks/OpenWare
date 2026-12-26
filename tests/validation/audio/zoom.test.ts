import { expect, test } from "vitest";
import {
	type Editor,
	expectNear,
	hundredths,
	makeGap,
	makeTone,
	openEditor,
	openFiles,
	random,
	select,
	TOLERANCE,
} from "./support.ts";

/** Expects the Timeline to read `start` to `end`. */
function expectVisible(tool: Editor, start: number, end: number): void {
	const { view } = tool.state();
	expectNear(view.start, start, TOLERANCE.time, "Timeline start");
	expectNear(view.end, end, TOLERANCE.time, "Timeline end");
}

test("audio.zoom.selection", async () => {
	const values = random("audio.zoom.selection");
	const tone = makeTone(values);
	const start = hundredths(values, 0.1, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.1);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("view.zoom-selection");
	expectVisible(tool, start, end);
});

test("audio.zoom.in-out", async () => {
	const tone = makeTone(random("audio.zoom.in-out"));
	const tool = await openFiles(tone.file);
	await tool.run("view.zoom-in");
	await tool.run("view.zoom-in");
	expectVisible(tool, 0, tone.seconds / 4);
	await tool.run("view.zoom-out");
	expectVisible(tool, 0, tone.seconds / 2);
});

test("audio.zoom.fit", async () => {
	const gap = makeGap(random("audio.zoom.fit"));
	const tool = await openFiles(gap.file);
	for (let i = 0; i < 3; i++) await tool.run("view.zoom-in");
	expectVisible(tool, 0, gap.seconds / 8);
	await tool.run("view.fit-width");
	expectVisible(tool, 0, gap.seconds);
});

test("audio.zoom.wheel", async () => {
	const values = random("audio.zoom.wheel");
	const gap = makeGap(values);
	const time = hundredths(values, 0.5, gap.seconds - 0.5);
	const tool = await openFiles(gap.file);
	// The second notch starts from a view that no longer begins at 0 s.
	for (const notch of [1, 2]) {
		const before = tool.state().view;
		const share = (time - before.start) / (before.end - before.start);
		await tool.run("view.zoom-about", { time, steps: 1 });
		const { start, end } = tool.state().view;
		expect(end - start, `seconds shown after notch ${notch}`).toBeLessThan(
			before.end - before.start,
		);
		expect(start).toBeLessThanOrEqual(time);
		expect(end).toBeGreaterThanOrEqual(time);
		expectNear(
			(time - start) / (end - start),
			share,
			0.01,
			`position of ${time} s across the track area after notch ${notch}`,
		);
	}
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
