import type { AudioSent } from "@openware/tool-sdk/headless";
import { trackSession } from "@openware/tool-sdk/headless";
import { createFakePlatform } from "@openware/tool-sdk/testing";
import { expect, test, vi } from "vitest";
import { createSession } from "../../headless.ts";
import { connectSession } from "../../model/command.ts";
import { addTrack, project, type Track } from "../../model/project.ts";
import { connectSending, sendSelectedItems, sendToMenu, sendTrackItem } from "./state.ts";

const RATE = 8000;
const seconds = (length: number, level = 0.25) => [new Float32Array(length * RATE).fill(level)];

/** The editor with a 1 s track named drums and a 2 s track named bass, and what it sent. */
function editor() {
	const tool = trackSession(createSession());
	connectSession(tool);
	addTrack("drums", RATE, seconds(1));
	addTrack("bass", RATE, seconds(2));
	const send = async (args: Record<string, unknown> = {}) => {
		const sent = (await tool.run("file.send-to", args)) as AudioSent;
		return { app: sent.app, files: sent.files.map(({ name, seconds }) => [name, seconds]) };
	};
	return { tool, send };
}

const item = (name: string) => {
	const found = sendToMenu.items.find((each) => each.name === name);
	if (found === undefined) throw new Error(`Send To has no item ${name}`);
	return found;
};

test("sends the whole project as one file named as an export, to the app named in a session without the platform", async () => {
	const { send } = editor();
	expect(await send({ app: "wave-editor" })).toEqual({
		app: "wave-editor",
		files: [["drums.wav", 2]],
	});
	expect((await send({ what: "project" })).app, "no app is named").toBeNull();
});

test("sends the selected time of the selected tracks as one file", async () => {
	const { tool, send } = editor();
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [1] });
	expect((await send({ what: "selection" })).files).toEqual([["drums.wav", 0.5]]);
});

test("sends each selected track whole as a file of its own, in track order", async () => {
	const { tool, send } = editor();
	addTrack("drums", RATE, seconds(3));
	await tool.run("select.time", { start: 0.25, end: 0.5, tracks: [0, 1, 2] });
	expect((await send({ what: "tracks" })).files).toEqual([
		["drums.wav", 1],
		["bass.wav", 2],
		["drums 2.wav", 3],
	]);
	await tool.run("track.mute", { track: 1 });
	await tool.run("select.time", { start: 0.25, end: 0.5, tracks: [1] });
	expect((await send({ what: "tracks" })).files, "a muted track is sent as it sounds").toEqual([
		["bass.wav", 2],
	]);
});

test("nothing to send is a problem, and nothing is sent", async () => {
	const empty = trackSession(createSession());
	await expect(empty.run("file.send-to")).rejects.toThrow("There is no audio to send.");
	const { tool } = editor();
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [0] });
	await expect(tool.run("file.send-to", { what: "selection" })).rejects.toThrow(
		"Select the audio to send first.",
	);
	await tool.run("select.none");
	await expect(tool.run("file.send-to", { what: "tracks" })).rejects.toThrow(
		"Select the tracks to send first.",
	);
	await expect(tool.run("file.send-to", { what: "clips" })).rejects.toThrow(
		"Send the project, the selection or the tracks.",
	);
});

test("in the app the files go to Openware, which says which app took them", async () => {
	const { tool, send } = editor();
	const platform = createFakePlatform({ sendsTo: "Audio editor (desktop)" });
	connectSending(platform.openware.files);
	await tool.run("select.time", { start: 0, end: 0.5, tracks: [0, 1] });
	expect(await send({ what: "tracks" })).toEqual({
		app: "Audio editor (desktop)",
		files: [
			["drums.wav", 1],
			["bass.wav", 2],
		],
	});
	const [sent] = platform.sent;
	expect(sent?.files.map(({ name, type }) => [name, type])).toEqual([
		["drums.wav", "audio/wav"],
		["bass.wav", "audio/wav"],
	]);
	const [drums] = sent?.files ?? [];
	expect(new TextDecoder().decode(new Uint8Array(drums?.data ?? new ArrayBuffer(0), 0, 4))).toBe(
		"RIFF",
	);
	platform.sendTo(null);
	expect((await send()).app, "the person chose no app").toBeNull();
	expect(platform.sent).toHaveLength(2);
});

test("File > Send To offers what there is to send and runs the command through the session", async () => {
	const tool = trackSession(createSession());
	connectSession(tool);
	const enabled = () => sendToMenu.items.map((each) => each.enabled?.() !== false);
	expect(sendToMenu.items.map(({ name }) => name)).toEqual([
		"Selected Audio",
		"Selected Tracks",
		"Entire Project",
	]);
	expect(enabled()).toEqual([false, false, false]);
	addTrack("drums", RATE, seconds(1));
	await tool.run("select.none");
	expect(enabled()).toEqual([false, false, true]);
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [0] });
	expect(enabled()).toEqual([false, true, true]);
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [0] });
	expect(enabled()).toEqual([true, true, true]);

	const platform = createFakePlatform();
	connectSending(platform.openware.files);
	item("Selected Audio").run({});
	await vi.waitFor(() => expect(platform.sent).toHaveLength(1));
	expect(platform.sent[0]?.files.map(({ name }) => name)).toEqual(["drums.wav"]);
});

test("sends the track named by its index whole and alone, selected or not, and changes nothing", async () => {
	const { tool, send } = editor();
	await tool.run("track.mute", { track: 1 });
	await tool.run("track.solo", { track: 0 });
	await tool.run("select.time", { start: 0.25, end: 0.5, tracks: [0] });
	expect(await send({ track: 1, app: "wave-editor" })).toEqual({
		app: "wave-editor",
		files: [["bass.wav", 2]],
	});
	expect((await send({ track: 0, what: "tracks" })).files).toEqual([["drums.wav", 1]]);
	expect(tool.state().selection).toMatchObject({ start: 0.25, end: 0.5 });
	expect(project.tracks.map(({ selected, mute, solo }) => [selected, !!mute, !!solo])).toEqual([
		[true, false, true],
		[false, true, false],
	]);
});

test("a track without audio to send, or another what beside it, is a problem", async () => {
	const { tool } = editor();
	await tool.run("tracks.add-mono");
	await tool.run("tracks.add-label");
	for (const track of [2, 3, 9, -1])
		await expect(tool.run("file.send-to", { track })).rejects.toThrow("There is no audio to send.");
	await expect(tool.run("file.send-to", { track: 0, what: "selection" })).rejects.toThrow(
		"Send the project, the selection or the tracks.",
	);
});

test("Send Track in a Track menu sends that track through the session, and is disabled without clips", async () => {
	const { tool } = editor();
	await tool.run("tracks.add-mono");
	const [, bass, empty] = project.tracks as [Track, Track, Track];
	expect(sendTrackItem(bass).name).toBe("Send Track");
	expect(sendTrackItem(bass).enabled?.()).toBe(true);
	expect(sendTrackItem(empty).enabled?.()).toBe(false);

	const platform = createFakePlatform();
	connectSending(platform.openware.files);
	sendTrackItem(bass).run({});
	await vi.waitFor(() => expect(platform.sent).toHaveLength(1));
	expect(platform.sent[0]?.files.map(({ name }) => name)).toEqual(["bass.wav"]);
});

test("the right-click sends follow File > Send To's items", async () => {
	const { tool } = editor();
	const enabled = () => sendSelectedItems.map((each) => each.enabled?.() !== false);
	expect(sendSelectedItems.map(({ name }) => name)).toEqual([
		"Send Selected Audio",
		"Send Selected Tracks",
	]);
	await tool.run("select.none");
	expect(enabled()).toEqual([false, false]);
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [1] });
	expect(enabled()).toEqual([false, true]);
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [1] });
	expect(enabled()).toEqual([true, true]);

	const platform = createFakePlatform();
	connectSending(platform.openware.files);
	sendSelectedItems[1]?.run({});
	await vi.waitFor(() => expect(platform.sent).toHaveLength(1));
	expect(platform.sent[0]?.files.map(({ name }) => name)).toEqual(["bass.wav"]);
});
