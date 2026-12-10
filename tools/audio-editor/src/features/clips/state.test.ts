import { trackSession } from "@openware/tool-sdk/headless";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { type Command, connectSession } from "../../model/command.ts";
import { addTrack, project, type Track } from "../../model/project.ts";
import { audioMenuAt } from "./state.ts";

const clips = () => project.tracks[0]?.clips.map(({ name, start, end }) => [name, start, end]);

describe("clip commands", () => {
	it("split the clip named directly at the cursor", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("select.time", { start: 0.3, end: 0.3, tracks: [] });
		await tool.run("clip.split", { track: 0, clip: 0 });
		expect(clips()).toEqual([
			["tone", 0, 0.3],
			["tone", 0.3, 1],
		]);
	});

	it("select a clip's time and rename it", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)], [{ name: "tone", start: 0.2, end: 0.7 }]);
		await tool.run("select.clip", { track: 0, clip: 0 });
		expect(tool.state().selection).toMatchObject({ start: 0.2, end: 0.7 });
		await tool.run("clip.rename", { name: "Intro" });
		expect(clips()).toEqual([["Intro", 0.2, 0.7]]);
	});
});

describe("the right-click menu of a track's audio", () => {
	const item = (id: string | undefined, name: string): Command => ({
		...(id === undefined ? {} : { id }),
		name,
		run: () => undefined,
	});
	const parts = {
		take: [item("edit.cut", "Cut"), item("edit.copy", "Copy")],
		paste: [item("edit.paste", "Paste")],
		clip: () => [item(undefined, "Pitch and Speed")],
		last: [item(undefined, "Send Selected Audio"), item(undefined, "Send Selected Tracks")],
	};
	/** A right-click at `time` on the content of a track, which shows the time in view across 1000 pixels. */
	const clickAt = (time: number) => {
		const { start, end } = project.view;
		return {
			clientX: 100 + ((time - start) / (end - start)) * 1000,
			currentTarget: { getBoundingClientRect: () => ({ left: 100, width: 1000 }) },
		} as unknown as MouseEvent;
	};
	/** The editor with one track whose clip, tone, spans 0.2 to 0.7 s. */
	function editor() {
		const tool = trackSession(createSession());
		connectSession(tool);
		addTrack(
			"tone",
			10,
			[new Float32Array(10).fill(0.5)],
			[{ name: "tone", start: 0.2, end: 0.7 }],
		);
		return { tool, track: project.tracks[0] as Track };
	}
	const names = (menu: Command[]) => menu.map(({ name }) => name);
	const onClip = [
		...["Cut", "Copy", "Paste", "Split Clip", "Join Clips", "Rename Clip", "Pitch and Speed"],
		...["Send Selected Audio", "Send Selected Tracks"],
	];

	it("is the Clip menu and the sends on a clip, with Cut and Copy on the selection inside it", async () => {
		const { tool, track } = editor();
		await tool.run("select.time", { start: 0.3, end: 0.5, tracks: [0] });
		const menu = audioMenuAt(clickAt(0.4), track, parts);
		expect(names(menu)).toEqual(onClip);
		expect(menu.slice(0, 2), "Edit > Cut and Copy themselves").toEqual(parts.take);
	});

	it("takes the whole clip with Cut and Copy when the click is outside the selection", async () => {
		const { tool, track } = editor();
		await tool.run("select.none");
		const unselected = audioMenuAt(clickAt(0.4), track, parts);
		expect(unselected[1], "no track is selected, so Copy takes the clip").not.toBe(parts.take[1]);
		unselected[1]?.run({});
		expect(tool.state().selection).toMatchObject({ start: 0.2, end: 0.7 });
		expect(clips()).toEqual([["tone", 0.2, 0.7]]);

		await tool.run("select.time", { start: 0.3, end: 0.5, tracks: [0] });
		const menu = audioMenuAt(clickAt(0.6), track, parts);
		expect(names(menu)).toEqual(onClip);
		expect(tool.state().selection, "the right-click itself selects nothing").toMatchObject({
			start: 0.3,
			end: 0.5,
		});
		menu[0]?.run({});
		expect(clips(), "Cut took the clip, not the selection").toEqual([]);
		expect(tool.state().clipboard).toMatchObject({ length: 0.5 });
	});

	it("is Paste and the sends where the track has no clip", () => {
		const { track } = editor();
		expect(names(audioMenuAt(clickAt(0.9), track, parts))).toEqual([
			"Paste",
			"Send Selected Audio",
			"Send Selected Tracks",
		]);
	});
});
