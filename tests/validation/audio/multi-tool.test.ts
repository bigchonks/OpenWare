import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	expectSelection,
	openEditor,
	select,
	TOLERANCE,
} from "./support.ts";

/** "About" for a time set with the mouse: 1 % of the visible time range. */
function aboutTime(tool: Editor): number {
	const { start, end } = tool.state().view;
	return (end - start) / 100;
}

test("audio.multi-tool.select", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("tool.multi");
	expect(tool.state().tool, "Multi-Tool reads as pressed").toBe("multi");
	await select(tool, 0.25, 0.75);
	expectSelection(tool, 0.25, 0.75, aboutTime(tool));
	expect(tool.state().tool).toBe("multi");
});

test("audio.multi-tool.move", async () => {
	const tool = await openEditor("tone.wav");
	await tool.run("view.zoom-out");
	const { start, end } = tool.state().view;
	expectNear(start, 0, TOLERANCE.time, "Timeline start");
	expectNear(end, 2, TOLERANCE.time, "Timeline end");
	await tool.run("tool.multi");
	// Ctrl and a drag right by 0.5 s moves the track's clips.
	await tool.run("clip.move", { track: 0, clip: 0, by: 0.5 });
	expect(clipSpans(tool)).toEqual(["tone, 0.500 to 1.500 s"]);
});
