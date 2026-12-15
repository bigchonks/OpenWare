import { isSilent, lengthSeconds } from "@openware/e2e/audio";
import { expect, test } from "vitest";
import {
	clipSpans,
	decoded,
	detachAtSilences,
	expectNear,
	expectSameAudio,
	expectSelection,
	exported,
	hundredths,
	makeGap,
	makeTone,
	openFiles,
	random,
	selectAll,
	setCursor,
	spanName,
	TOLERANCE,
	word,
} from "./support.ts";

test("audio.clips.split", async () => {
	const values = random("audio.clips.split");
	const tone = makeTone(values);
	const at = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, at), spanName("tone", at, tone.seconds)]);
	expectSameAudio(await exported(tool), await decoded(tone.file));
});

test("audio.clips.join", async () => {
	const values = random("audio.clips.join");
	const tone = makeTone(values);
	const at = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("clip.split");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, at), spanName("tone", at, tone.seconds)]);
	await selectAll(tool);
	await tool.run("clip.join");
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, tone.seconds)]);
});

test("audio.clips.detach", async () => {
	const gap = makeGap(random("audio.clips.detach"));
	const tool = await openFiles(gap.file);
	await selectAll(tool);
	await tool.run("clip.detach-at-silences");
	expect(clipSpans(tool)).toEqual([
		spanName("gap", 0, gap.ends),
		spanName("gap", gap.resumes, gap.seconds),
	]);
});

test("audio.clips.delete-clip", async () => {
	const gap = makeGap(random("audio.clips.delete-clip"));
	const tool = await openFiles(gap.file);
	await detachAtSilences(tool, gap);
	await tool.run("select.clip", { track: 0, clip: 0 });
	expectSelection(tool, 0, gap.ends);
	await tool.run("edit.delete");
	expect(clipSpans(tool)).toEqual([spanName("gap", gap.resumes, gap.seconds)]);
	const audio = await exported(tool);
	expectNear(lengthSeconds(audio), gap.seconds, TOLERANCE.length, "length");
	expect(
		isSilent(audio, { start: 0, end: gap.resumes }),
		"the time before the clip is silent",
	).toBe(true);
});

test("audio.clips.rename", async () => {
	const values = random("audio.clips.rename");
	const tone = makeTone(values);
	const name = word(values);
	const tool = await openFiles(tone.file);
	await tool.run("select.clip", { track: 0, clip: 0 });
	await tool.run("clip.rename", { name });
	expect(clipSpans(tool)).toEqual([spanName(name, 0, tone.seconds)]);
});

test("audio.clips.menu", async () => {
	const values = random("audio.clips.menu");
	const tone = makeTone(values);
	const at = hundredths(values, 0.2, tone.seconds - 0.2);
	const tool = await openFiles(tone.file);
	await setCursor(tool, at);
	await tool.run("clip.split", { track: 0, clip: 0 });
	expect(clipSpans(tool)).toEqual([spanName("tone", 0, at), spanName("tone", at, tone.seconds)]);
});
