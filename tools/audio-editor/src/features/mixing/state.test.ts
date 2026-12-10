import { expect, test } from "vitest";
import { createSession } from "../../headless.ts";
import { addTrack } from "../../model/project.ts";

/** A session with two one-second tracks, the second selected. */
async function twoTracks() {
	const tool = createSession();
	addTrack("a", 10, [new Float32Array(10)]);
	addTrack("b", 10, [new Float32Array(10)]);
	await tool.run("track.select", { track: 1 });
	return tool;
}
const waveTracks = (tool: Awaited<ReturnType<typeof twoTracks>>) =>
	tool.state().tracks.flatMap((track) => (track.kind === "wave" ? [track] : []));
test("mixing commands keep gain and pan within their sliders' ranges and pan the selected tracks", async () => {
	const tool = await twoTracks();
	await tool.run("track.gain", { track: 0, gain: -50 });
	await tool.run("track.pan", { track: 0, pan: 30 });
	await tool.run("tracks.pan-left");
	expect(waveTracks(tool).map(({ gain, pan }) => `${gain} ${pan}`)).toEqual(["-36 30", "0 -100"]);
});
test("mixing commands flip a track's Mute without on, and mute and unmute the selected tracks", async () => {
	const tool = await twoTracks();
	await tool.run("track.mute", { track: 0 });
	await tool.run("tracks.mute");
	expect(waveTracks(tool).map((track) => track.mute)).toEqual([true, true]);
	await tool.run("tracks.unmute");
	await tool.run("track.mute", { track: 0, on: true });
	expect(waveTracks(tool).map((track) => track.mute)).toEqual([true, false]);
});
