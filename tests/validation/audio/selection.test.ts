import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	expectSelection,
	hundredths,
	makeGap,
	makeTone,
	openFiles,
	random,
	select,
	selectAll,
	selectedTracks,
	setCursor,
} from "./support.ts";

/** A stretch drawn from `values` within the first 0.85 s, at least 0.2 s long. */
function stretch(values: Random): [number, number] {
	const start = hundredths(values, 0.1, 0.45);
	return [start, hundredths(values, start + 0.2, 0.85)];
}

test("audio.selection.drag", async () => {
	const values = random("audio.selection.drag");
	const [tone, [start, end]] = [makeTone(values), stretch(values)];
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	expect(selectedTracks(tool)).toEqual([0]);
	expectSelection(tool, start, end);
});

test("audio.selection.shift-click", async () => {
	const values = random("audio.selection.shift-click");
	const [tone, [start, end]] = [makeTone(values), stretch(values)];
	const tool = await openFiles(tone.file);
	await setCursor(tool, start);
	await tool.run("select.extend", { to: end });
	expectSelection(tool, start, end);
});

test("audio.selection.typed", async () => {
	const values = random("audio.selection.typed");
	const [tone, [start, end]] = [makeTone(values), stretch(values)];
	const tool = await openFiles(tone.file);
	await setCursor(tool, hundredths(values, 0.05, start));
	await tool.run("select.time", { start });
	await tool.run("select.time", { end });
	expectSelection(tool, start, end);
	expect(selectedTracks(tool)).toEqual([0]);
});

test("audio.selection.tracks", async () => {
	const values = random("audio.selection.tracks");
	const [tone, gap, [start, end]] = [makeTone(values), makeGap(values), stretch(values)];
	const tool = await openFiles(tone.file, gap.file);
	await select(tool, start, end, [0, 1]);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, start, end);
	await tool.run("track.select", { track: 1, mode: "toggle" });
	expect(selectedTracks(tool)).toEqual([0]);
	expectSelection(tool, start, end);
});

test("audio.selection.all", async () => {
	const values = random("audio.selection.all");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const tool = await openFiles(tone.file, gap.file);
	await selectAll(tool);
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, 0, Math.max(tone.seconds, gap.seconds));
});

test("audio.selection.mode", async () => {
	const values = random("audio.selection.mode");
	const [tone, [start, end]] = [makeTone(values), stretch(values)];
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("view.selection-mode", { mode: "start-length" });
	expect(tool.state().view.selectionMode).toBe("start-length");
	expectSelection(tool, start, end);
});
