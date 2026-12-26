import { isSilent, lengthSeconds, onsets, zeroCrossingFrequency } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	decoded,
	detachAtSilences,
	expectNear,
	expectSameAudio,
	exported,
	hundredths,
	makeGap,
	makeShortTone,
	makeTone,
	openFiles,
	random,
	setCursor,
	spanName,
	TOLERANCE,
	trackNames,
} from "./support.ts";

test("audio.clip-move.drag", async () => {
	const values = random("audio.clip-move.drag");
	const tone = makeTone(values);
	const by = hundredths(values, 0.5, 1.5);
	const tool = await openFiles(tone.file);
	await tool.run("clip.move", { track: 0, clip: 0, by });
	expect(clipSpans(tool)).toEqual([spanName("tone", by, by + tone.seconds)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), by + tone.seconds, TOLERANCE.length, "length");
	expect(isSilent(audio, { start: 0, end: by }), "the time before the clip is silent").toBe(true);
	await tool.run("history.undo");
	expect(clipSpans(tool), "after undo").toEqual([spanName("tone", 0, tone.seconds)]);
});

test("audio.clip-move.no-overlap", async () => {
	const values = random("audio.clip-move.no-overlap");
	const gap = makeGap(values);
	// Dragged left onto the first clip, so that it would overlap the first clip's end.
	const by = -Math.round((gap.resumes - gap.ends + hundredths(values, 0.1, 0.2)) * 100) / 100;
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	await tool.run("clip.move", { track: 0, clip: 1, by });
	const end = gap.ends + gap.seconds - gap.resumes;
	expect(clipSpans(tool)).toEqual([spanName("gap", 0, gap.ends), spanName("gap", gap.ends, end)]);
	expectNear(lengthSeconds(await exported(tool)), end, TOLERANCE.length, "length");
});

test("audio.clip-move.trim", async () => {
	const values = random("audio.clip-move.trim");
	const tone = makeTone(values);
	const to = hundredths(values, 0.3, tone.seconds - 0.3);
	const tool = await openFiles(tone.file);
	await tool.run("clip.trim", { track: 0, clip: 0, edge: "end", to });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, to)]);
	expectNear(lengthSeconds(await exported(tool)), to, TOLERANCE.length, "first length");
	await tool.run("clip.trim", { track: 0, clip: 0, edge: "end", to: tone.seconds });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
	expectSameAudio(await exported(tool), await decoded(tone.file));
	// Only the clip named is trimmed: with the tone cut in two, the first half stays as it is.
	const cut = hundredths(values, 0.3, 0.5);
	const end = hundredths(values, cut + 0.1, tone.seconds - 0.1);
	await setCursor(tool, cut);
	await tool.run("clip.split");
	await tool.run("clip.trim", { track: 0, clip: 1, edge: "end", to: end });
	expect(clipSpans(tool), "two clips, the second trimmed").toEqual([
		spanName("tone", 0, cut),
		spanName("tone", cut, end),
	]);
});

test("audio.clip-move.stretch", async () => {
	const values = random("audio.clip-move.stretch");
	const tone = makeShortTone(values);
	const to = Math.round(tone.seconds * values.float(1.6, 2) * 100) / 100;
	const tool = await openFiles(tone.file);
	await tool.run("clip.stretch", { track: 0, clip: 0, edge: "end", to });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, to)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), to, to * TOLERANCE.aboutLength, "length");
	const frequency = zeroCrossingFrequency(audio, "middle half");
	const { frequency: expected } = tone;
	expectNear(frequency, expected, expected * TOLERANCE.aboutFrequency, "middle-half frequency");
});

test("audio.clip-move.trim-blank", async () => {
	const values = random("audio.clip-move.trim-blank");
	const tone = makeTone(values);
	const by = hundredths(values, 0.5, 1.5);
	const tool = await openFiles(tone.file);
	await tool.run("clip.move", { track: 0, clip: 0, by });
	expect(clipSpans(tool)).toEqual([spanName("tone", by, by + tone.seconds)]);
	const audio = await exported(tool, { trimBlank: true });
	expectNear(lengthSeconds(audio), tone.seconds, TOLERANCE.length, "length");
	expectNear(onsets(audio)[0] ?? Number.POSITIVE_INFINITY, 0, TOLERANCE.length, "first sound");
	const frequency = zeroCrossingFrequency(audio, "first 10 %");
	const { frequency: expected } = tone;
	expectNear(frequency, expected, expected * TOLERANCE.frequency, "frequency of the first 10 %");
});

test("audio.clip-move.other-track", async () => {
	const values = random("audio.clip-move.other-track");
	const tone = makeTone(values);
	const by = Math.round((tone.seconds + hundredths(values, 0, 0.5)) * 100) / 100;
	const tool = await openFiles(tone.file, tone.file);
	await tool.run("clip.move", { track: 1, clip: 0, by, onto: 0 });
	expect(trackNames(tool)).toEqual(["tone", "tone"]);
	expect(clipSpans(tool, 0)).toEqual([
		spanName("tone", 0, tone.seconds),
		spanName("tone", by, by + tone.seconds),
	]);
	expect(clipSpans(tool, 1)).toEqual([]);
});
