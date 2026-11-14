import { test } from "vitest";
import { detachAtSilences, expectSelection, openEditor, select, setCursor } from "./support.ts";

test("audio.cursor.jumps", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 0);
	await tool.run("cursor.seek-forward");
	await tool.run("cursor.seek-forward");
	expectSelection(tool, 2, 2);
	await tool.run("cursor.seek-back");
	expectSelection(tool, 1, 1);
});

test("audio.cursor.track-ends", async () => {
	const tool = await openEditor("gap.wav");
	await setCursor(tool, 1);
	await tool.run("cursor.track-end");
	expectSelection(tool, 3, 3);
	await tool.run("cursor.track-start");
	expectSelection(tool, 0, 0);
});

test("audio.cursor.boundaries", async () => {
	const tool = await openEditor("gap.wav");
	await detachAtSilences(tool);
	await setCursor(tool, 0);
	await tool.run("cursor.next-clip-boundary");
	expectSelection(tool, 0.5, 0.5);
	await tool.run("cursor.next-clip-boundary");
	expectSelection(tool, 2.5, 2.5);
});

test("audio.cursor.collapse", async () => {
	const tool = await openEditor("gap.wav");
	await select(tool, 1, 2);
	await tool.run("cursor.right");
	expectSelection(tool, 2, 2);
});
