import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

describe("zoom commands", () => {
	it("zoom about a time, keeping it in place across the track area", async () => {
		const tool = createSession();
		addTrack("gap", 10, [new Float32Array(30)]);
		await tool.run("view.zoom-about", { time: 1.5, steps: 1 });
		expect(tool.state().view).toMatchObject({ start: 0.75, end: 2.25 });
	});

	it("collapse a track, flipping it or as told", async () => {
		const tool = createSession();
		addTrack("gap", 10, [new Float32Array(30)]);
		await tool.run("track.collapse", { track: 0 });
		expect(tool.state().tracks[0]?.collapsed).toBe(true);
		await tool.run("track.collapse", { track: 0, on: true });
		expect(tool.state().tracks[0]?.collapsed).toBe(true);
		await tool.run("track.collapse", { track: 0, on: false });
		expect(tool.state().tracks[0]?.collapsed).toBe(false);
	});
});
