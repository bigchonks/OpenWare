import { isSilent, lengthSeconds, sameSamples } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import type { Random } from "../../harness/seed.ts";
import {
	clipSpans,
	decoded,
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	RATE,
	random,
	select,
	setCursor,
	spanName,
	TOLERANCE,
} from "./support.ts";

/** A stretch of a tone `seconds` long drawn from `values`, at least 0.15 s from its ends. */
function middle(values: Random, seconds: number): [number, number] {
	const start = hundredths(values, 0.15, 0.4);
	return [start, hundredths(values, start + 0.2, seconds - 0.15)];
}

test("audio.remove-special.leave-gap", async () => {
	const values = random("audio.remove-special.leave-gap");
	const tone = makeTone(values);
	const [start, end] = middle(values, tone.seconds);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.delete-leave-gap");
	const length = tone.seconds;
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, start), spanName("tone", end, length)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), length, TOLERANCE.length, "length");
	expect(isSilent(audio, { start, end }), `${start} to ${end} s is silent`).toBe(true);
});

test("audio.remove-special.cut-gap", async () => {
	const values = random("audio.remove-special.cut-gap");
	const tone = makeTone(values);
	const cut = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, 0, cut);
	await tool.run("edit.cut-leave-gap");
	expect(clipSpans(tool)).toEqual([spanName("tone", cut, tone.seconds)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: cut }), `the first ${cut} s is silent`).toBe(true);
	// The audio cut is on the clipboard: pasted at the end, it is there as it was.
	await setCursor(tool, tone.seconds);
	await tool.run("edit.paste");
	const [pasted, original] = [await exported(tool), await decoded(tone.file)].map(
		({ channels }) => channels[0] ?? new Float32Array(),
	);
	expect(
		sameSamples(
			pasted?.subarray(Math.round(tone.seconds * RATE)) ?? new Float32Array(),
			original?.subarray(0, Math.round(cut * RATE)) ?? new Float32Array(),
		),
		"the audio pasted is the audio cut",
	).toBe(true);
});

test("audio.remove-special.silence", async () => {
	const tone = makeTone(random("audio.remove-special.silence"));
	const tool = await openFiles(tone.file);
	await select(tool, 0, tone.seconds);
	await tool.run("edit.silence");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expect(isSilent(audio), "the file is silent").toBe(true);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
});

test("audio.remove-special.trim", async () => {
	const values = random("audio.remove-special.trim");
	const tone = makeTone(values);
	const [start, end] = middle(values, tone.seconds);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.trim");
	expect(clipSpans(tool)).toEqual([spanName("tone", start, end)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), end, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: start }), `the first ${start} s is silent`).toBe(true);
});
