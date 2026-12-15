import { lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	clipSpans,
	type Editor,
	expectNear,
	expectSelection,
	exported,
	hundredths,
	labelSpans,
	makeGap,
	makeTone,
	openFiles,
	random,
	select,
	selectAll,
	selectedTracks,
	setCursor,
	spanName,
	TOLERANCE,
	type Tone,
	trackNames,
	wait,
	waveTrack,
	word,
} from "./support.ts";

/** A tone drawn from `values` open with the point label `text` at `at` seconds on Labels 1, the second track. */
async function toneWithLabel(
	values: Random,
	text: string,
	at: number,
): Promise<{ tool: Editor; tone: Tone }> {
	const tone = makeTone(values);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("label.add", { text });
	expect(labelSpans(tool, 1)).toEqual([spanName(text, at, at)]);
	return { tool, tone };
}

/** A stretch before 0.45 s drawn from `values`, at least 0.1 s long. */
function early(values: Random): [number, number] {
	const start = hundredths(values, 0.1, 0.25);
	return [start, hundredths(values, start + 0.1, 0.45)];
}

test("audio.labels.add", async () => {
	const values = random("audio.labels.add");
	const tone = makeTone(values);
	const [start, end] = early(values);
	const text = word(values);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("label.add", { text });
	expect(trackNames(tool)).toEqual(["tone", "Labels 1"]);
	expect(labelSpans(tool, 1)).toEqual([spanName(text, start, end)]);
});

test("audio.labels.point", async () => {
	const values = random("audio.labels.point");
	const tone = makeTone(values);
	const at = hundredths(values, 0.1, tone.seconds - 0.1);
	const text = word(values);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("label.add", { text });
	expect(labelSpans(tool, 1)).toEqual([spanName(text, at, at)]);
});

test("audio.labels.drag", async () => {
	const values = random("audio.labels.drag");
	const [at, to] = [hundredths(values, 0.1, 0.4), hundredths(values, 0.5, 0.85)];
	const { tool } = await toneWithLabel(values, "Mark", at);
	await tool.run("label.set", { track: 1, label: 0, start: to, end: to });
	expect(labelSpans(tool, 1)).toEqual([spanName("Mark", to, to)]);
});

test("audio.labels.cut-with", async () => {
	const values = random("audio.labels.cut-with");
	const [start, end] = early(values);
	const at = hundredths(values, end + 0.1, 0.85);
	const { tool, tone } = await toneWithLabel(values, "L1", at);
	await selectAll(tool);
	await tool.run("select.time", { start, end });
	expect(selectedTracks(tool)).toEqual([0, 1]);
	await tool.run("edit.cut");
	const cut = end - start;
	expect(labelSpans(tool, 1)).toEqual([spanName("L1", at - cut, at - cut)]);
	const left = tone.seconds - cut;
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, start), spanName("tone", start, left)]);
	expectNear(lengthSeconds(await exported(tool)), left, TOLERANCE.length, "length");
});

test("audio.labels.cut-without", async () => {
	const values = random("audio.labels.cut-without");
	const [start, end] = early(values);
	const at = hundredths(values, end + 0.1, 0.85);
	const { tool, tone } = await toneWithLabel(values, "L1", at);
	await select(tool, start, end);
	expect(selectedTracks(tool)).toEqual([0]);
	await tool.run("edit.cut");
	const last = waveTrack(tool).clips.at(-1)?.end ?? 0;
	const left = tone.seconds - (end - start);
	expectNear(last, left, TOLERANCE.time, "end of the tone track's audio");
	expect(labelSpans(tool, 1)).toEqual([spanName("L1", at, at)]);
});

test("audio.labels.next", async () => {
	const values = random("audio.labels.next");
	const tone = makeTone(values);
	const [start, end] = early(values);
	const at = hundredths(values, end + 0.1, 0.85);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("label.add", { text: "Intro" });
	await setCursor(tool, at);
	await tool.run("label.add", { text: "Mark" });
	expect(labelSpans(tool, 1)).toEqual([spanName("Intro", start, end), spanName("Mark", at, at)]);
	await setCursor(tool, 0);
	await tool.run("select.next-label");
	expectSelection(tool, start, end);
	await tool.run("select.next-label");
	expectSelection(tool, at, at);
	await tool.run("select.previous-label");
	expectSelection(tool, start, end);
});

test("audio.labels.while-playing", async () => {
	const values = random("audio.labels.while-playing");
	const gap = makeGap(values);
	const played = hundredths(values, 0.6, 1.4);
	const tool = await openFiles(gap.file);
	await tool.run("transport.play");
	await wait(tool, played);
	await tool.run("label.add-at-playback", { text: "Here" });
	const { tracks } = tool.state();
	const labels = tracks.flatMap((track) => (track.kind === "label" ? track.labels : []));
	const here = labels.find((label) => label.text === "Here");
	expect(here, "a label named Here").toBeDefined();
	expect(here?.start, "the label's start").toBeGreaterThanOrEqual(played - 0.2);
	expect(here?.end, "the label's end").toBeLessThanOrEqual(played + 0.5);
});
