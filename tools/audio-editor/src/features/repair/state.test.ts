import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Repair rebuilds the selected samples from the level and slope of the audio on each side", async () => {
	const tool = createSession();
	addTrack("click", 8, [Float32Array.of(0, 1, 2, 9, -9, 5, 6, 7)]);
	await tool.run("select.time", { start: 0.375, end: 0.625, tracks: [0] });
	await tool.run("effect.repair");
	const repaired = Array.from(project.tracks[0]?.channels[0] ?? [], Math.round);
	expect(repaired).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
	addTrack("long", 1000, [new Float32Array(1000)]);
	await tool.run("select.all");
	await expect(tool.run("effect.repair")).rejects.toThrow("up to 128 samples");
});
