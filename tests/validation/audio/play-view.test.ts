import { expect, test } from "vitest";
import { type Editor, expectNear, openEditor, select, TOLERANCE, wait } from "./support.ts";

/** Expects the Timeline to read `start` to `end`. */
function expectVisible(tool: Editor, start: number, end: number): void {
	const { view } = tool.state();
	expectNear(view.start, start, TOLERANCE.time, "Timeline start");
	expectNear(view.end, end, TOLERANCE.time, "Timeline end");
}

/** gap.wav zoomed in until the Timeline reads 0.000 to 0.750 s. */
async function zoomedGap(): Promise<Editor> {
	const tool = await openEditor("gap.wav");
	for (let i = 0; i < 2; i++) await tool.run("view.zoom-in");
	expectVisible(tool, 0, 0.75);
	return tool;
}

test("audio.play-view.follow", async () => {
	const tool = await zoomedGap();
	expect(tool.state().view.continuousScrolling, "Continuous scrolling, at first").toBe(false);
	await tool.run("transport.play");
	await wait(tool, 1.5);
	expect(tool.state().view.start, "the Timeline's start").toBeGreaterThan(0.5);
});

test("audio.play-view.continuous", async () => {
	const tool = await zoomedGap();
	await tool.run("transport.continuous-scrolling", { on: true });
	expect(tool.state().view.continuousScrolling).toBe(true);
	await tool.run("transport.play");
	await wait(tool, 1);
	const { transport, view } = tool.state();
	const middle = (view.start + view.end) / 2;
	const tolerance = (view.end - view.start) / 10;
	expectNear(transport.position, middle, tolerance, "the audio position from the middle");
});

test("audio.play-view.skip", async () => {
	const tool = await zoomedGap();
	await select(tool, 2, 2.5);
	expectVisible(tool, 0, 0.75);
	await tool.run("view.skip-to-selection-start");
	const { start, end } = tool.state().view;
	expect(start, "the Timeline's start").toBeLessThanOrEqual(2);
	expect(end, "the Timeline's end").toBeGreaterThanOrEqual(2);
});
