import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Invert negates the selected samples alone", async () => {
	const tool = createSession();
	addTrack("ramp", 4, [Float32Array.of(0.5, -0.25, 1, 0.75)]);
	await tool.run("select.time", { start: 0.25, end: 0.75, tracks: [0] });
	await tool.run("effect.invert");
	expect(Array.from(project.tracks[0]?.channels[0] ?? [])).toEqual([0.5, 0.25, -1, 0.75]);
});
