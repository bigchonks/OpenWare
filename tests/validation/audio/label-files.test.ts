import { expect, test } from "vitest";
import { type Editor, importLabels, labelSpans, openEditor, text, trackNames } from "./support.ts";

/** tone.wav and labels.txt imported. */
async function toneWithLabels(): Promise<Editor> {
	const tool = await openEditor("tone.wav");
	await importLabels(tool);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	return tool;
}

/** The cues of a SubRip file as their number, start, end and text. */
function subRipCues(content: string): { cue: string; start: string; end: string; text: string }[] {
	return content
		.replace(/^﻿/, "")
		.replace(/\r\n/g, "\n")
		.trim()
		.split(/\n{2,}/)
		.map((block) => {
			const [cue = "", times = "", ...lines] = block.split("\n");
			const [start = "", end = ""] = times.split("-->");
			return { cue: cue.trim(), start: start.trim(), end: end.trim(), text: lines.join("\n") };
		});
}

test("audio.label-files.import", async () => {
	const tool = await openEditor("tone.wav");
	await importLabels(tool);
	expect(trackNames(tool)).toEqual(["tone", "labels"]);
	expect(labelSpans(tool, 1)).toEqual(["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
});

test("audio.label-files.text", async () => {
	const tool = await toneWithLabels();
	const file = await tool.save({ format: "labels", name: "labels.txt" });
	expect(text(file).trimEnd().split(/\r?\n/)).toEqual([
		"0.200000\t0.200000\tIntro",
		"0.500000\t0.800000\tVerse",
	]);
});

test("audio.label-files.subrip", async () => {
	const tool = await toneWithLabels();
	const file = await tool.save({ format: "labels", name: "labels.srt" });
	expect(subRipCues(text(file))).toEqual([
		{ cue: "1", start: "00:00:00,200", end: "00:00:00,200", text: "Intro" },
		{ cue: "2", start: "00:00:00,500", end: "00:00:00,800", text: "Verse" },
	]);
});
