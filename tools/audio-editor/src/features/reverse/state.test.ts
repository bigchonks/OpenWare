import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

test("Reverse reverses the selected samples of each channel, leaving the rest in place", async () => {
	const tool = createSession();
	addTrack("ramp", 4, [Float32Array.of(1, 2, 3, 4), Float32Array.of(5, 6, 7, 8)]);
	await tool.run("select.time", { start: 0.25, end: 1, tracks: [0] });
	await tool.run("effect.reverse");
	const channels = project.tracks[0]?.channels.map((samples) => Array.from(samples).join());
	expect(channels).toEqual(["1,4,3,2", "5,8,7,6"]);
});
