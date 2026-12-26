import { lengthSeconds, peakDb, sameSamples, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	db,
	decoded,
	expectNear,
	exported,
	hundredths,
	makeTone,
	openFiles,
	random,
	select,
	selectAll,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
} from "./support.ts";

test("audio.edit.delete-middle", async () => {
	const values = random("audio.edit.delete-middle");
	const tone = makeTone(values);
	const start = hundredths(values, 0.15, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.delete");
	const left = tone.seconds - (end - start);
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, start), spanName("tone", start, left)]);
	expectNear(lengthSeconds(await exported(tool)), left, TOLERANCE.length, "length");
});

test("audio.edit.cut", async () => {
	const values = random("audio.edit.cut");
	const tone = makeTone(values);
	const cut = hundredths(values, 0.3, tone.seconds - 0.3);
	const rest = Math.round((tone.seconds - cut) * 100) / 100;
	const tool = await openFiles(tone.file);
	await select(tool, 0, cut);
	await tool.run("edit.cut");
	await setCursor(tool, rest);
	await tool.run("edit.paste");
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	const original = await decoded(tone.file);
	const [from, to] = [
		Math.round(cut * original.sampleRate),
		Math.round(tone.seconds * original.sampleRate),
	];
	const first = (audio.channels[0] ?? new Float32Array()).subarray(0, to - from);
	const after = (original.channels[0] ?? new Float32Array()).subarray(from, to);
	expect(sameSamples(first, after), "the start matches the tone after the cut").toBe(true);
});

test("audio.edit.paste-middle", async () => {
	const values = random("audio.edit.paste-middle");
	const tone = makeTone(values);
	const at = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await selectAll(tool);
	await tool.run("edit.copy");
	await setCursor(tool, at);
	await tool.run("edit.paste");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, 2 * tone.seconds)]);
	const { start, end } = tool.state().selection;
	expect(end, "the selection ends no earlier than it starts").toBeGreaterThanOrEqual(start);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), 2 * tone.seconds, TOLERANCE.length, "length");
	const { frequency } = tone;
	expectNear(zeroCrossingFrequency(audio), frequency, frequency * TOLERANCE.frequency, "frequency");
	expectNear(peakDb(audio), db(tone.amplitude), TOLERANCE.level, "peak");
});

test("audio.edit.nothing-selected", async () => {
	const tone = makeTone(random("audio.edit.nothing-selected"));
	const tool = await openFiles(tone.file);
	await tool.run("edit.cut");
	expect(tool.state().problem, "no message").toBeNull();
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
});

test("audio.edit.duplicate", async () => {
	const values = random("audio.edit.duplicate");
	const tone = makeTone(values);
	const start = hundredths(values, 0.1, 0.4);
	const end = hundredths(values, start + 0.2, tone.seconds - 0.1);
	const tool = await openFiles(tone.file);
	await select(tool, start, end);
	await tool.run("edit.duplicate");
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 1)).toEqual([spanName("tone", start, end)]);
	expect(clipSpans(tool, 0)).toEqual([spanName("tone", 0, tone.seconds)]);
});

test("audio.edit.delete-key", async () => {
	const values = random("audio.edit.delete-key");
	const tone = makeTone(values);
	const end = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await select(tool, 0, end);
	await tool.run("edit.delete");
	expectNear(lengthSeconds(await exported(tool)), tone.seconds - end, TOLERANCE.length, "length");
});
