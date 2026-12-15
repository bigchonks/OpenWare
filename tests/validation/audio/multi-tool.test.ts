import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	expectSelection,
	hundredths,
	makeTone,
	openFiles,
	random,
	select,
	spanName,
	TOLERANCE,
} from "./support.ts";

/** "About" for a time set with the mouse: 1 % of the visible time range. */
function aboutTime(tool: Editor): number {
	const { start, end } = tool.state().view;
	return (end - start) / 100;
}

test("audio.multi-tool.select", async () => {
	const values = random("audio.multi-tool.select");
	const tone = makeTone(values);
	const start = hundredths(values, 0.1, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.1);
	const tool = await openFiles(tone.file);
	await tool.run("tool.multi");
	expect(tool.state().tool, "Multi-Tool reads as pressed").toBe("multi");
	await select(tool, start, end);
	expectSelection(tool, start, end, aboutTime(tool));
	expect(tool.state().tool).toBe("multi");
});

test("audio.multi-tool.move", async () => {
	const values = random("audio.multi-tool.move");
	const tone = makeTone(values);
	const by = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await tool.run("view.zoom-out");
	const { start, end } = tool.state().view;
	expectNear(start, 0, TOLERANCE.time, "Timeline start");
	expectNear(end, 2 * tone.seconds, TOLERANCE.time, "Timeline end");
	await tool.run("tool.multi");
	// Ctrl and a drag right moves the track's clips.
	await tool.run("clip.move", { track: 0, clip: 0, by });
	expect(clipSpans(tool)).toEqual([spanName("tone", by, by + tone.seconds)]);
});
