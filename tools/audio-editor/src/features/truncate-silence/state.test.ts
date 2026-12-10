import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack, project } from "../../model/project.ts";

/** Two tracks at 4 samples a second, silent for 1 s and 0.75 s, and the samples their clips hold after Truncate Silence. */
async function truncated(settings: Record<string, unknown>): Promise<string[]> {
	const tool = createSession();
	addTrack("a", 4, [Float32Array.of(1, 0, 0, 0, 0, 1)]);
	addTrack("b", 4, [Float32Array.of(1, 1, 0, 0, 0, 1)]);
	await tool.run("select.all");
	await tool.run("effect.truncate-silence", { duration: 0.5, truncateTo: 0.25, ...settings });
	return project.tracks.map((track) => {
		const end = Math.round((track.clips.at(-1)?.end ?? 0) * 4);
		return Array.from(track.channels[0] ?? [])
			.slice(0, end)
			.join();
	});
}
test("Truncate Silence shortens only the silence common to the selected tracks unless they are truncated independently", async () => {
	expect(await truncated({})).toEqual(["1,0,0,1", "1,1,0,1"]);
	expect(await truncated({ truncateTracksIndependently: true })).toEqual(["1,0,1", "1,1,0,1"]);
});
test("Truncate Silence compresses what each silence has beyond the shortest acted on", async () => {
	// The 1 s silence keeps its 0.5 s and half the rest; the 0.75 s one rounds back to all of it.
	const settings = { action: "compress", compressTo: 50, truncateTracksIndependently: true };
	expect(await truncated(settings)).toEqual(["1,0,0,0,1", "1,1,0,0,0,1"]);
});
