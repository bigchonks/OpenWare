import { test } from "vitest";
import {
	detachAtSilences,
	expectSelection,
	hundredths,
	makeGap,
	openFiles,
	random,
	select,
	setCursor,
} from "./support.ts";

test("audio.cursor.jumps", async () => {
	const values = random("audio.cursor.jumps");
	const gap = makeGap(values);
	const from = hundredths(values, 0, gap.seconds - 2.1);
	const tool = await openFiles(gap.file);
	await setCursor(tool, from);
	await tool.run("cursor.seek-forward");
	await tool.run("cursor.seek-forward");
	expectSelection(tool, from + 2, from + 2);
	await tool.run("cursor.seek-back");
	expectSelection(tool, from + 1, from + 1);
	await setCursor(tool, 1.5);
	await tool.run("cursor.seek-back");
	expectSelection(tool, 0.5, 0.5);
});

test("audio.cursor.track-ends", async () => {
	const values = random("audio.cursor.track-ends");
	const gap = makeGap(values);
	const tool = await openFiles(gap.file);
	await setCursor(tool, hundredths(values, 0.2, gap.seconds - 0.2));
	await tool.run("cursor.track-end");
	expectSelection(tool, gap.seconds, gap.seconds);
	await tool.run("cursor.track-start");
	expectSelection(tool, 0, 0);
});

test("audio.cursor.boundaries", async () => {
	const gap = makeGap(random("audio.cursor.boundaries"));
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	await setCursor(tool, 0);
	await tool.run("cursor.next-clip-boundary");
	expectSelection(tool, gap.ends, gap.ends);
	await tool.run("cursor.next-clip-boundary");
	expectSelection(tool, gap.resumes, gap.resumes);
});

test("audio.cursor.collapse", async () => {
	const values = random("audio.cursor.collapse");
	const gap = makeGap(values);
	const start = hundredths(values, 0.2, 1.2);
	const end = hundredths(values, start + 0.2, gap.seconds - 0.2);
	const tool = await openFiles(gap.file);
	await select(tool, start, end);
	await tool.run("cursor.right");
	expectSelection(tool, end, end);
});
