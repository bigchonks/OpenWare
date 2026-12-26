import { expect, test } from "vitest";
import {
	detachAtSilences,
	expectSelection,
	exported,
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

test("audio.select-commands.all-tracks", async () => {
	const values = random("audio.select-commands.all-tracks");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const [start, end] = [hundredths(values, 0.1, 0.4), hundredths(values, 0.5, 0.85)];
	const tool = await openFiles(tone.file, gap.file);
	await select(tool, start, end);
	await tool.run("select.all-tracks");
	expect(selectedTracks(tool)).toEqual([0, 1]);
	expectSelection(tool, start, end);
});

test("audio.select-commands.to-ends", async () => {
	const values = random("audio.select-commands.to-ends");
	const gap = makeGap(values);
	const [first, second] = [hundredths(values, 0.2, 1.2), hundredths(values, 0.2, 2.3)];
	const tool = await openFiles(gap.file);
	await setCursor(tool, first);
	await tool.run("select.cursor-to-track-end");
	expectSelection(tool, first, gap.seconds);
	await setCursor(tool, second);
	await tool.run("select.track-start-to-cursor");
	expectSelection(tool, 0, second);
});

test("audio.select-commands.store", async () => {
	const values = random("audio.select-commands.store");
	const gap = makeGap(values);
	const [start, end] = [hundredths(values, 0.1, 1), hundredths(values, 1.1, 2.3)];
	const tool = await openFiles(gap.file);
	await select(tool, start, end);
	await tool.run("select.store");
	await selectAll(tool);
	expectSelection(tool, 0, gap.seconds);
	await tool.run("select.retrieve");
	expectSelection(tool, start, end);
});

test("audio.select-commands.zero", async () => {
	const values = random("audio.select-commands.zero");
	// No louder than tone.wav and at most 480 Hz, in whole cycles, so that a sample next to a zero
	// crossing is as near 0 as tone.wav's are.
	const seconds = hundredths(values, 0.9, 1.5);
	const frequency = Math.round(values.int(380, 480) * seconds) / seconds;
	const tone = makeTone(values, { amplitude: values.int(300, 500) / 1000, frequency, seconds });
	const [start, end] = [values.int(1, 50) / 1000, hundredths(values, 0.4, tone.seconds - 0.2)];
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("select.zero-crossings");
	// The tone crosses zero every 1.3 ms or less.
	expectSelection(tool, start, end, 0.01);
	const samples = (await exported(tool, { range: "selection" })).channels[0] ?? new Float32Array();
	expect(samples.length, "samples exported").toBeGreaterThan(0);
	expect(Math.abs(samples[0] ?? 1), "the first sample").toBeLessThanOrEqual(0.02);
	expect(Math.abs(samples.at(-1) ?? 1), "the last sample").toBeLessThanOrEqual(0.02);
});

test("audio.select-commands.next-clip", async () => {
	const gap = makeGap(random("audio.select-commands.next-clip"));
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	await tool.run("select.clip", { track: 0, clip: 0 });
	expectSelection(tool, 0, gap.ends);
	await tool.run("select.next-clip");
	expectSelection(tool, gap.resumes, gap.seconds);
	await tool.run("select.previous-clip");
	expectSelection(tool, 0, gap.ends);
});
