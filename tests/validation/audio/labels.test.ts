import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	type Editor,
	expectNear,
	expectSelection,
	exported,
	labelSpans,
	openEditor,
	select,
	selectAll,
	selectedTracks,
	setCursor,
	TOLERANCE,
	trackNames,
	wait,
	waveTrack,
} from "./support.ts";

/** tone.wav open with the point label `text` at `at` seconds on Labels 1, the second track. */
async function toneWithLabel(text: string, at: number): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, at);
	await tool.run("label.add", { text });
	expect(labelSpans(tool, 1)).toEqual([`${text}, ${at.toFixed(3)} s`]);
	return tool;
}

test("audio.labels.add", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.2, 0.4);
	await tool.run("label.add", { text: "Intro" });
	expect(trackNames(tool)).toEqual(["tone", "Labels 1"]);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 to 0.400 s"]);
});

test("audio.labels.point", async () => {
	const tool = await openEditor("tone.wav");
	await setCursor(tool, 0.5);
	await tool.run("label.add", { text: "Mark" });
	expect(labelSpans(tool, 1)).toEqual(["Mark, 0.500 s"]);
});

test("audio.labels.drag", async () => {
	const tool = await toneWithLabel("Mark", 0.5);
	await tool.run("label.set", { track: 1, label: 0, start: 0.7, end: 0.7 });
	expect(labelSpans(tool, 1)).toEqual(["Mark, 0.700 s"]);
});

test("audio.labels.cut-with", async () => {
	const tool = await toneWithLabel("L1", 0.8);
	await selectAll(tool);
	await tool.run("select.time", { start: 0.2, end: 0.4 });
	expect(selectedTracks(tool)).toEqual([0, 1]);
	await tool.run("edit.cut");
	expect(labelSpans(tool, 1)).toEqual(["L1, 0.600 s"]);
	expect(clipSpans(tool)).toEqual(["tone, 0.000 to 0.200 s", "tone, 0.200 to 0.800 s"]);
	expectNear(lengthSeconds(await exported(tool)), 0.8, TOLERANCE.length, "length");
});

test("audio.labels.cut-without", async () => {
	const tool = await toneWithLabel("L1", 0.8);
	await select(tool, 0.2, 0.4);
	expect(selectedTracks(tool)).toEqual([0]);
	await tool.run("edit.cut");
	const end = waveTrack(tool).clips.at(-1)?.end ?? 0;
	expectNear(end, 0.8, TOLERANCE.time, "end of the tone track's audio");
	expect(labelSpans(tool, 1)).toEqual(["L1, 0.800 s"]);
});

test("audio.labels.next", async () => {
	const tool = await openEditor("tone.wav");
	await select(tool, 0.2, 0.4);
	await tool.run("label.add", { text: "Intro" });
	await setCursor(tool, 0.7);
	await tool.run("label.add", { text: "Mark" });
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 to 0.400 s", "Mark, 0.700 s"]);
	await setCursor(tool, 0);
	await tool.run("select.next-label");
	expectSelection(tool, 0.2, 0.4);
	await tool.run("select.next-label");
	expectSelection(tool, 0.7, 0.7);
	await tool.run("select.previous-label");
	expectSelection(tool, 0.2, 0.4);
});

test("audio.labels.while-playing", async () => {
	const tool = await openEditor("gap.wav");
	await tool.run("transport.play");
	await wait(tool, 1);
	await tool.run("label.add-at-playback", { text: "Here" });
	const { tracks } = tool.state();
	const labels = tracks.flatMap((track) => (track.kind === "label" ? track.labels : []));
	const here = labels.find((label) => label.text === "Here");
	expect(here, "a label named Here").toBeDefined();
	expect(here?.start, "the label's start").toBeGreaterThanOrEqual(0.8);
	expect(here?.end, "the label's end").toBeLessThanOrEqual(1.5);
});
