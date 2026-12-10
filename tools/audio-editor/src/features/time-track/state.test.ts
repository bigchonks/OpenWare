import { expect, it } from "vitest";
import { createSession } from "../../headless.ts";
import { project, type Track } from "../../model/project.ts";
import { speedAt, timeTrackMenu } from "./state.ts";

it("adds one time track whose speed runs between its points, within its range", async () => {
	const tool = createSession();
	await tool.run("tracks.add-time");
	expect(tool.state().disabled).toContain("tracks.add-time");
	await tool.run("track.speed-point", { track: 0, time: 3, speed: 50 });
	await tool.run("track.speed-point", { track: 0, time: 1, speed: 400 });
	const speeds = () => [0, 2, 5].map((time) => speedAt(project.tracks[0] as Track, time));
	expect(speeds()).toEqual([200, 125, 50]);
	await timeTrackMenu(project.tracks[0] as Track)[3]?.run({});
	expect(speeds()[1]).toBeCloseTo(100);
});
