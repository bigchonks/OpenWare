import {
	type App,
	choose,
	chooseFiles,
	expect,
	expectSpans,
	expectTracks,
	importEach,
	type SavedFile,
	savedThroughDialog,
	test,
	text,
} from "./support.ts";

/** Imports labels.txt with File > Import > Labels. */
async function importLabels(app: App): Promise<void> {
	await choose(app, "File", "Import", "Labels");
	await chooseFiles(app, ["labels.txt"]);
}

/** Exports the labels with File > Export Other > Export Labels, choosing the file type by its name. */
async function exportLabels(app: App, fileName: string): Promise<SavedFile> {
	return savedThroughDialog(app, fileName, () =>
		choose(app, "File", "Export Other", "Export Labels"),
	);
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

test("audio.label-files.import", async ({ app }) => {
	await importEach(app, "tone.wav");
	await importLabels(app);
	await expectTracks(app, ["tone", "labels"]);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
});

test("audio.label-files.text", async ({ app }) => {
	await importEach(app, "tone.wav");
	await importLabels(app);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	const file = await exportLabels(app, "labels.txt");
	expect(text(file).trimEnd().split(/\r?\n/)).toEqual([
		"0.200000\t0.200000\tIntro",
		"0.500000\t0.800000\tVerse",
	]);
});

test("audio.label-files.subrip", async ({ app }) => {
	await importEach(app, "tone.wav");
	await importLabels(app);
	await expectSpans(app, "labels", ["Intro, 0.200 s", "Verse, 0.500 to 0.800 s"]);
	const file = await exportLabels(app, "labels.srt");
	expect(subRipCues(text(file))).toEqual([
		{ cue: "1", start: "00:00:00,200", end: "00:00:00,200", text: "Intro" },
		{ cue: "2", start: "00:00:00,500", end: "00:00:00,800", text: "Verse" },
	]);
});
