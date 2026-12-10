import { describe, expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

const round = (time: number) => Math.round(time * 1e6) / 1e6;
const spans = (index = 0) =>
	project.tracks[index]?.clips.map(({ start, end }) => [round(start), round(end)]);
const ramp = () => Float32Array.from({ length: 10 }, (_, i) => i + 1);

describe("clip moves", () => {
	it("move all of a track's clips together, but not before the project's start", async () => {
		const tool = createSession();
		const clips = [
			{ name: "a", start: 0.2, end: 0.4 },
			{ name: "b", start: 0.6, end: 1 },
		];
		addTrack("ramp", 10, [ramp()], clips);
		await tool.run("clip.move", { track: 0, clip: 1, by: -0.5, all: true });
		expect(spans()).toEqual([
			[0, 0.2],
			[0.4, 0.8],
		]);
	});
});
