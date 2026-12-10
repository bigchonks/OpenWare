import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** The first `count` samples of the track, those its clips hold. */
const samples = (count: number) =>
	Array.from(project.tracks[0]?.channels[0] ?? [])
		.slice(0, count)
		.join();
test("Silence goes in at the cursor, lengthening the clip, or replaces the selected time", async () => {
	const tool = createSession();
	addTrack("ones", 4, [new Float32Array(4).fill(1)]);
	await tool.run("select.time", { start: 0.5, end: 0.5, tracks: [0] });
	await tool.run("generate.silence", { duration: 0.5 });
	expect(samples(6)).toBe("1,1,0,0,1,1");
	expect(project.tracks[0]?.clips.map(({ start, end }) => `${start} ${end}`).join()).toBe("0 1.5");
	await tool.run("select.time", { start: 1, end: 1.25, tracks: [0] });
	await tool.run("generate.silence");
	expect(samples(6)).toBe("1,1,0,0,0,1");
});
