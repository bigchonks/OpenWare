import type { AudioWaveTrack } from "@openware/tool-sdk/headless";
import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

function twoTracks() {
	const tool = createSession();
	addTrack("half", 100, [new Float32Array(100).fill(0.5)]);
	addTrack("loud", 100, [new Float32Array(100).fill(1)]);
	const scale = (index = 0) => (tool.state().tracks[index] as AudioWaveTrack).scale;
	return { tool, scale };
}

describe("waveform views", () => {
	it("zooms the vertical scale in and out about 0, within its full range", async () => {
		const { tool, scale } = twoTracks();
		await tool.run("track.scale-zoom-in", { track: 0 });
		await tool.run("track.scale-zoom-in", { track: 0 });
		expect(scale()).toEqual({ bottom: -0.25, top: 0.25 });
		expect(scale(1)).toEqual({ bottom: -1, top: 1 });
		await tool.run("track.scale-zoom-out", { track: 0 });
		await tool.run("track.scale-zoom-out", { track: 0 });
		await tool.run("track.scale-zoom-out", { track: 0 });
		expect(scale()).toEqual({ bottom: -1, top: 1 });
	});
});
