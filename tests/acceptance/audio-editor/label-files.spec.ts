import { expect, test } from "@openware/e2e";
import type { Page } from "@playwright/test";
import {
	button,
	choose,
	chooseFilesFromMenu,
	dialog,
	expectSpans,
	expectTracks,
	openWith,
	type SavedFile,
	savedAfter,
	setControl,
	type Tool,
	text,
} from "./support.ts";

async function importLabels(page: Page, tool: Tool): Promise<void> {
	await chooseFilesFromMenu(page, tool, ["labels.txt"], ["File", "Import", "Labels"]);
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
}

/** Exports the labels with File > Export Other > Export Labels, choosing the file type by its name. */
async function exportLabels(page: Page, tool: Tool, fileName: string): Promise<SavedFile> {
	await choose(tool, "File", "Export Other", "Export Labels");
	const window = dialog(tool, "Export Labels");
	await expect(window).toBeVisible();
	await setControl(window, "File name", fileName);
	return savedAfter(page, () => button(window, "Export").click());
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

test("audio.label-files.import", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await chooseFilesFromMenu(page, tool, ["labels.txt"], ["File", "Import", "Labels"]);
	await expectTracks(tool, ["tone", "labels"]);
	await expectSpans(tool, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
});

test("audio.label-files.text", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await importLabels(page, tool);
	const file = await exportLabels(page, tool, "labels.txt");
	expect(text(file).trimEnd().split(/\r?\n/)).toEqual([
		"0.200000\t0.200000\tIntro",
		"0.500000\t0.800000\tVerse",
	]);
});

test("audio.label-files.subrip", async ({ page }) => {
	const tool = await openWith(page, "tone.wav");
	await importLabels(page, tool);
	const file = await exportLabels(page, tool, "labels.srt");
	expect(subRipCues(text(file))).toEqual([
		{ cue: "1", start: "00:00:00,200", end: "00:00:00,200", text: "Intro" },
		{ cue: "2", start: "00:00:00,500", end: "00:00:00,800", text: "Verse" },
	]);
});
