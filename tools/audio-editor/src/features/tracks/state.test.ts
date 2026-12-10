import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** A session with the tracks `names`, each one second long. */
function withTracks(...names: string[]) {
	const tool = createSession();
	for (const name of names) addTrack(name, 10, [new Float32Array(10)]);
	return tool;
}
const names = (tool: ReturnType<typeof createSession>) => tool.state().tracks.map((t) => t.name);
test("track commands number new tracks after the default name and select the last alone", async () => {
	const tool = withTracks("Audio 1");
	await tool.run("tracks.add-stereo");
	expect(names(tool)).toEqual(["Audio 1", "Audio 2"]);
	expect(tool.state().tracks.map((track) => track.selected)).toEqual([false, true]);
});
test("track commands move a track by its index, keeping a drop past the end at the bottom", async () => {
	const tool = withTracks("a", "b", "c");
	await tool.run("track.move", { track: 0, to: 9 });
	expect(names(tool)).toEqual(["b", "c", "a"]);
	await tool.run("track.move-up", { track: 1 });
	await tool.run("track.rename", { track: 2, name: "z" });
	expect(names(tool)).toEqual(["c", "b", "z"]);
});
