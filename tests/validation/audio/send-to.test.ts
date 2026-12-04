import { expect, test } from "vitest";
import type { AudioSent } from "../../../packages/tool-sdk/src/headless/index.ts";
import {
	type Editor,
	editorBeside,
	importAudio,
	problemAfter,
	select,
	setCursor,
} from "./support.ts";

// File > Send To hands audio to another app (docs/platform.md, Files between apps). The native
// editor sends to an installed app, which the test installs as the Openware app does. The browser
// editor's session runs without the platform and resolves as if the app named took the files.

const APP = "wave-editor";

/** The editor with the named fixtures imported, beside an installed app that opens WAV files. */
async function editorWith(...names: string[]): Promise<Editor> {
	const { tool } = await editorBeside({ [APP]: [".wav", ".mp3"], notes: [".txt"] });
	if (names.length > 0) await importAudio(tool, ...names);
	return tool;
}

/** Runs File > Send To > `what` for the app, and gives each file's name and length. */
async function send(tool: Editor, what: string): Promise<[string, number][]> {
	const sent = (await tool.run("file.send-to", { app: APP, what })) as AudioSent;
	expect(sent.app, "the app the files went to").toBe(APP);
	return sent.files.map((file) => [file.name, Math.round(file.seconds * 1000) / 1000]);
}

test("audio.send-to.project", async () => {
	const tool = await editorWith("tone.wav", "gap.wav");
	expect(await send(tool, "project")).toEqual([["tone.wav", 3]]);
	const sent = (await tool.run("file.send-to", { app: APP })) as AudioSent;
	expect(sent.files, "project is the default").toHaveLength(1);
});

test("audio.send-to.selection", async () => {
	const tool = await editorWith("tone.wav");
	await select(tool, 0.25, 0.75);
	expect(await send(tool, "selection")).toEqual([["tone.wav", 0.5]]);
});

test("audio.send-to.tracks", async () => {
	const tool = await editorWith("tone.wav", "gap.wav", "stereo.wav");
	await select(tool, 0.25, 0.75, [0, 1]);
	await tool.run("track.mute", { track: 0, on: true });
	expect(await send(tool, "tracks"), "each selected track whole, in track order").toEqual([
		["tone.wav", 1],
		["gap.wav", 3],
	]);
});

test("audio.send-to.track", async () => {
	const tool = await editorWith("tone.wav", "gap.wav");
	await select(tool, 0.25, 0.75, [0]);
	await tool.run("track.mute", { track: 1, on: true });
	const sent = (await tool.run("file.send-to", { app: APP, track: 1 })) as AudioSent;
	expect(sent.app, "the app the file went to").toBe(APP);
	const files = sent.files.map((file) => [file.name, Math.round(file.seconds * 1000) / 1000]);
	expect(files, "the track alone and whole, though muted and not selected").toEqual([
		["gap.wav", 3],
	]);
	expect(await send(tool, "selection"), "the selection is as it was").toEqual([["tone.wav", 0.5]]);
	const missing = await problemAfter(tool, () => tool.run("file.send-to", { app: APP, track: 5 }));
	expect(missing, "a track that is not there").not.toBe("");
});

test("audio.send-to.nothing", async () => {
	const empty = await editorWith();
	expect(await problemAfter(empty, () => empty.run("file.send-to", { app: APP }))).not.toBe("");

	const tool = await editorWith("tone.wav");
	await setCursor(tool, 0.5);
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
