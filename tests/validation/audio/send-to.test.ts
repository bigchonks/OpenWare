import { expect, test } from "vitest";
import type { AudioSent, HeadlessFile } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	editorBeside,
	hundredths,
	importFiles,
	makeGap,
	makeStereo,
	makeTone,
	problemAfter,
	random,
	select,
	selectedTracks,
	setCursor,
	waveTrack,
} from "./support.ts";

// File > Send To hands audio to another app (docs/platform.md, Files between apps). The native
// editor sends to an installed app, which the test installs as the Openware app does. The browser
// editor's session runs without the platform and resolves as if the app named took the files.

const APP = "wave-editor";

/** The editor with `files` imported, beside an installed app that opens WAV files. */
async function editorWith(...files: HeadlessFile[]): Promise<Editor> {
	const { tool } = await editorBeside({ [APP]: [".wav", ".mp3"], notes: [".txt"] });
	if (files.length > 0) await importFiles(tool, ...files);
	return tool;
}

/** Runs File > Send To > `what` for the app, and gives each file's name and length. */
async function send(tool: Editor, what: string): Promise<[string, number][]> {
	const sent = (await tool.run("file.send-to", { app: APP, what })) as AudioSent;
	expect(sent.app, "the app the files went to").toBe(APP);
	return sent.files.map((file) => [file.name, Math.round(file.seconds * 1000) / 1000]);
}

test("audio.send-to.project", async () => {
	const values = random("audio.send-to.project");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const tool = await editorWith(tone.file, gap.file);
	expect(await send(tool, "project")).toEqual([["tone.wav", gap.seconds]]);
	const sent = (await tool.run("file.send-to", { app: APP })) as AudioSent;
	expect(sent.files, "project is the default").toHaveLength(1);
});

test("audio.send-to.selection", async () => {
	const values = random("audio.send-to.selection");
	const tone = makeTone(values);
	const [start, end] = [hundredths(values, 0.1, 0.4), hundredths(values, 0.5, 0.85)];
	const tool = await editorWith(tone.file);
	await select(tool, start, end);
	expect(await send(tool, "selection")).toEqual([
		["tone.wav", Math.round((end - start) * 1000) / 1000],
	]);
});

test("audio.send-to.tracks", async () => {
	const values = random("audio.send-to.tracks");
	const [tone, gap, stereo] = [makeTone(values), makeGap(values), makeStereo(values)];
	const tool = await editorWith(tone.file, gap.file, stereo.file);
	await select(tool, hundredths(values, 0.1, 0.4), hundredths(values, 0.5, 0.85), [0, 1]);
	await tool.run("track.mute", { track: 0, on: true });
	expect(await send(tool, "tracks"), "each selected track whole, in track order").toEqual([
		["tone.wav", tone.seconds],
		["gap.wav", gap.seconds],
	]);
});

test("audio.send-to.track", async () => {
	const values = random("audio.send-to.track");
	const [tone, gap] = [makeTone(values), makeGap(values)];
	const [start, end] = [hundredths(values, 0.1, 0.4), hundredths(values, 0.5, 0.85)];
	const tool = await editorWith(tone.file, gap.file);
	await select(tool, start, end, [0]);
	await tool.run("track.mute", { track: 1, on: true });
	await tool.run("track.solo", { track: 0, on: true });
	const sent = (await tool.run("file.send-to", { app: APP, track: 1 })) as AudioSent;
	expect(sent.app, "the app the file went to").toBe(APP);
	const files = sent.files.map((file) => [file.name, Math.round(file.seconds * 1000) / 1000]);
	expect(files, "the track alone and whole, though muted and not selected").toEqual([
		["gap.wav", gap.seconds],
	]);
	expect(selectedTracks(tool), "the selected tracks are as they were").toEqual([0]);
	expect(waveTrack(tool, 1).mute, "Mute is as it was").toBe(true);
	expect(waveTrack(tool, 0).solo, "Solo is as it was").toBe(true);
	const selection = Math.round((end - start) * 1000) / 1000;
	expect(await send(tool, "selection"), "the selection is as it was").toEqual([
		["tone.wav", selection],
	]);
	const missing = await problemAfter(tool, () => tool.run("file.send-to", { app: APP, track: 5 }));
	expect(missing, "a track that is not there").not.toBe("");
});

test("audio.send-to.nothing", async () => {
	const empty = await editorWith();
	expect(await problemAfter(empty, () => empty.run("file.send-to", { app: APP }))).not.toBe("");

	const values = random("audio.send-to.nothing");
	const tone = makeTone(values);
	const tool = await editorWith(tone.file);
	await setCursor(tool, hundredths(values, 0.1, 0.85));
	const noTime = await problemAfter(tool, () =>
		tool.run("file.send-to", { app: APP, what: "selection" }),
	);
	expect(noTime, "no time is selected").not.toBe("");
	await tool.run("select.none");
	const noTracks = await problemAfter(tool, () =>
		tool.run("file.send-to", { app: APP, what: "tracks" }),
	);
	expect(noTracks, "no track is selected").not.toBe("");
});
