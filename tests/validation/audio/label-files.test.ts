import { expect, test } from "vitest";
import {
	type Editor,
	importLabelFile,
	type Labels,
	labelNames,
	labelSpans,
	makeLabels,
	makeTone,
	openFiles,
	random,
	text,
	trackNames,
} from "./support.ts";

/** A tone and a label file drawn for `id`, imported. */
async function toneWithLabels(id: string): Promise<{ tool: Editor; labels: Labels }> {
	const values = random(id);
	const [tone, labels] = [makeTone(values), makeLabels(values)];
	const tool = await openFiles(tone.file);
	await importLabelFile(tool, labels);
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels));
	return { tool, labels };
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

/** A time under a minute as SubRip writes it, such as 00:00:00,200. */
const subRipTime = (seconds: number): string =>
	`00:00:${String(Math.floor(seconds)).padStart(2, "0")},${String(Math.round((seconds % 1) * 1000)).padStart(3, "0")}`;

test("audio.label-files.import", async () => {
	const values = random("audio.label-files.import");
	const [tone, labels] = [makeTone(values), makeLabels(values)];
	const tool = await openFiles(tone.file);
	await importLabelFile(tool, labels);
	expect(trackNames(tool)).toEqual(["tone", "labels"]);
	expect(labelSpans(tool, 1)).toEqual(labelNames(labels));
});

test("audio.label-files.text", async () => {
	const { tool, labels } = await toneWithLabels("audio.label-files.text");
	const file = await tool.save({ format: "labels", name: "labels.txt" });
	expect(text(file).trimEnd().split(/\r?\n/)).toEqual(text(labels.file).trimEnd().split("\n"));
});

test("audio.label-files.subrip", async () => {
	const { tool, labels } = await toneWithLabels("audio.label-files.subrip");
	const file = await tool.save({ format: "labels", name: "labels.srt" });
	const { point, region } = labels;
	expect(subRipCues(text(file))).toEqual([
		{ cue: "1", start: subRipTime(point.at), end: subRipTime(point.at), text: point.text },
		{ cue: "2", start: subRipTime(region.start), end: subRipTime(region.end), text: region.text },
	]);
});
