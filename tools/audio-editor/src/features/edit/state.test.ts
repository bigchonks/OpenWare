import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { connectSession } from "../../model/command.ts";
import { addTrack, project } from "../../model/project.ts";
import { deleteOnKey } from "./state.ts";

const clipEnds = () => project.tracks[0]?.clips.map((clip) => clip.end);

describe("edit commands", () => {
	it("leave the audio alone while nothing is selected", async () => {
		const tool = createSession();
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("edit.cut");
		expect(tool.state().disabled).toContain("edit.cut");
		expect(clipEnds()).toEqual([1]);
	});

	it("delete the selected audio when Delete is pressed in the track area", async () => {
		const tool = createSession();
		connectSession(tool);
		addTrack("tone", 10, [new Float32Array(10)]);
		await tool.run("select.time", { start: 0, end: 0.5, tracks: [0] });
		deleteOnKey(new KeyboardEvent("keydown", { key: "Delete" }));
		await Promise.resolve();
		expect(clipEnds()).toEqual([0.5]);
	});
});
